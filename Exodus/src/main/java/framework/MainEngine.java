package framework;

import org.json.JSONArray;
import org.json.JSONObject;
import com.jayway.jsonpath.JsonPath;
import com.jayway.jsonpath.PathNotFoundException;
import java.util.*;

/**
 * AstraMigrate Enterprise - Main Processing Engine
 * =================================================
 * 
 * Core transformation engine that:
 * 1. Fetches entities from source vendor APIs
 * 2. Normalizes data using normalization-rules.xml
 * 3. Maps to Site24x7 format using site24x7-mappings.xml
 * 4. Resolves lookup IDs via Site24x7 API calls
 * 
 * @version 2.0.0
 */
public class MainEngine {

    // Cache for API lookup results (location_profiles, user_groups, etc.)
    private Map<String, Map<String, String>> globalCache = new HashMap<>();
    
    // Bridge from vendor types to framework types
    private Map<String, String> typeBridge = new HashMap<>();

    /**
     * Main entry point - fetches entities from source vendor and prepares for Site24x7
     */
    public List<Map<String, Object>> fetchAndPrepare(
            String vendor,
            Map<String, String> srcHeaders,
            String normXml,
            String mapXml,
            String targetBaseUrl,
            Map<String, String> targetHeaders) throws Exception {

        List<Map<String, Object>> preparedList = new ArrayList<>();

        // Load configuration from XML files
        this.typeBridge = XmlLoader.loadTypeBridge(normXml, vendor);
        Map<String, List<Map<String, String>>> mappingRules = XmlLoader.loadMappings(mapXml, vendor);
        Map<String, Map<String, String>> normPaths = XmlLoader.loadNormalizationPaths(normXml, vendor);
        Map<String, String> vendorConfig = XmlLoader.getVendorEntityConfig(normXml, vendor);

        System.out.println("=== AstraMigrate Engine Starting ===");
        System.out.println("DEBUG [MainEngine]: Vendor = " + vendor);
        System.out.println("DEBUG [MainEngine]: Type bridge mappings = " + typeBridge);
        System.out.println("DEBUG [MainEngine]: Available mapping rules = " + mappingRules.keySet());

        // Build the API URL
        String api = vendorConfig.get("api");
        String endpoint = vendorConfig.get("endpoint");

        if (api == null || api.isEmpty()) {
            throw new IllegalStateException("Vendor API URL missing for: " + vendor);
        }

        // Replace domain placeholder if present
        if (api.contains("{domain}")) {
            String actualDomain = srcHeaders.get("domain");
            if (actualDomain != null && !actualDomain.isEmpty()) {
                api = api.replace("{domain}", actualDomain.trim());
            } else {
                throw new RuntimeException("Domain credential is required but missing.");
            }
        }

        // Clean up URL
        api = api.replaceAll("/$", "");
        endpoint = (endpoint == null) ? "" : endpoint.replaceAll("^/", "");
        String finalUrl = api + (endpoint.isEmpty() ? "" : "/" + endpoint);

        System.out.println("DEBUG [MainEngine]: Fetching from URL = " + finalUrl);
        
        // Fetch raw data from vendor
        String rawData = GenericClient.fetch(finalUrl, srcHeaders);
        
        System.out.println("DEBUG [MainEngine]: Raw response length = " + rawData.length() + " chars");

        // Extract entities array using configured JSONPath
        String rootPath = vendorConfig.getOrDefault("rootPath", "$");
        System.out.println("DEBUG [MainEngine]: Using rootPath = " + rootPath);
        
        Object listObj = JsonPath.read(rawData, rootPath);
        JSONArray entities = new JSONArray(listObj instanceof List ? (List<?>) listObj : new ArrayList<>());
        
        System.out.println("DEBUG [MainEngine]: Total entities fetched = " + entities.length());

        // Pre-process entities for vendors that encode type in URL (e.g., Freshping)
        if ("freshping".equalsIgnoreCase(vendor)) {
            entities = preprocessFreshpingEntities(entities);
        }
        
        // Pre-process entities for custom monitor tool (all monitors are REST API, type derived from method)
        if ("custommonitor".equalsIgnoreCase(vendor)) {
            entities = preprocessCustomMonitorEntities(entities);
        }

        // Process each entity
        for (int i = 0; i < entities.length(); i++) {
            JSONObject sourceJson = entities.getJSONObject(i);
            String entityRawString = sourceJson.toString();
            
            // Determine the framework type from vendor type/subtype
            String frameworkType = determineFrameworkType(sourceJson, i);
            
            if (frameworkType == null || frameworkType.isEmpty()) {
                System.out.println("DEBUG [MainEngine]: Skipping entity[" + i + "] - no framework type mapping");
                continue;
            }

            // Check if we have mapping rules for this type
            if (!mappingRules.containsKey(frameworkType)) {
                System.out.println("DEBUG [MainEngine]: Skipping entity[" + i + "] - no mapping rules for type: " + frameworkType);
                System.out.println("DEBUG [MainEngine]:   Available mapping types: " + mappingRules.keySet());
                continue;
            }

            System.out.println("DEBUG [MainEngine]: Processing entity[" + i + "] as type: " + frameworkType);

            // Create the target model
            Model model = new Model();
            Map<String, String> normPathsForType = normPaths.get(frameworkType);
            
            if (normPathsForType == null) {
                normPathsForType = new HashMap<>();
                System.out.println("DEBUG [MainEngine]: Warning - no normalization paths for type: " + frameworkType);
            }

            // Apply mapping rules
            for (Map<String, String> rule : mappingRules.get(frameworkType)) {
                String targetField = rule.get("target");
                Object finalValue = null;

                try {
                    if ("api".equalsIgnoreCase(rule.get("resolve"))) {
                        // Resolve via Site24x7 API lookup
                        finalValue = resolveViaApiLookup(rule, targetField, frameworkType, 
                                                          targetBaseUrl, targetHeaders, 
                                                          entityRawString, normPathsForType);
                    } else {
                        // Direct field extraction and transformation
                        finalValue = extractAndTransform(rule, entityRawString, normPathsForType);
                    }
                } catch (Exception e) {
                    System.err.println("WARNING [MainEngine]: Error processing field '" + targetField + "': " + e.getMessage());
                    finalValue = rule.get("default");
                }

                if (finalValue != null) {
                    model.addField(targetField, finalValue);
                }
            }
            
            preparedList.add(model.data);
            System.out.println("DEBUG [MainEngine]: Successfully processed entity[" + i + "]: " + model.data.get("display_name"));
        }
        
        System.out.println("=== AstraMigrate Engine Complete ===");
        System.out.println("DEBUG [MainEngine]: Total entities processed = " + preparedList.size());
        
        return preparedList;
    }

    /**
     * Determines the framework type from vendor-specific type fields
     */
    private String determineFrameworkType(JSONObject sourceJson, int index) {
        // Extract type and subtype (case-insensitive)
        String sourceType = sourceJson.optString("type", "").toLowerCase().trim();
        String sourceSubtype = sourceJson.optString("subtype", "").toLowerCase().trim();
        
        System.out.println("DEBUG [MainEngine]: Entity[" + index + "] raw type='" + sourceType + "', subtype='" + sourceSubtype + "'");

        String frameworkType = null;
        
        // Priority 1: Try subtype first (more specific matching)
        if (!sourceSubtype.isEmpty()) {
            frameworkType = typeBridge.get(sourceSubtype);
            if (frameworkType != null) {
                System.out.println("DEBUG [MainEngine]:   Matched by subtype '" + sourceSubtype + "' -> " + frameworkType);
                return frameworkType;
            }
        }
        
        // Priority 2: Try type
        if (!sourceType.isEmpty()) {
            frameworkType = typeBridge.get(sourceType);
            if (frameworkType != null) {
                System.out.println("DEBUG [MainEngine]:   Matched by type '" + sourceType + "' -> " + frameworkType);
                return frameworkType;
            }
        }
        
        // Priority 3: Try combined key (type:subtype)
        if (!sourceType.isEmpty() && !sourceSubtype.isEmpty()) {
            String combinedKey = sourceType + ":" + sourceSubtype;
            frameworkType = typeBridge.get(combinedKey);
            if (frameworkType != null) {
                System.out.println("DEBUG [MainEngine]:   Matched by combined '" + combinedKey + "' -> " + frameworkType);
                return frameworkType;
            }
        }
        
        System.out.println("DEBUG [MainEngine]:   No mapping found. Available bridges: " + typeBridge.keySet());
        return null;
    }

    /**
     * Resolves a field value via Site24x7 API lookup
     */
    private Object resolveViaApiLookup(Map<String, String> rule, String targetField, 
                                        String frameworkType, String targetBaseUrl,
                                        Map<String, String> targetHeaders,
                                        String entityRawString, 
                                        Map<String, String> normPathsForType) {
        
        String lookupEndpoint = rule.get("endpoint");
        if (lookupEndpoint == null || lookupEndpoint.isEmpty()) {
            return rule.get("default");
        }
        
        

        String cacheUrl = targetBaseUrl.replaceAll("/$", "") + "/" + lookupEndpoint.replaceAll("^/", "");

        // Load into cache if not present
        if (!globalCache.containsKey(lookupEndpoint)) {
            loadCacheFromApi(cacheUrl, targetHeaders, lookupEndpoint, rule);
        }

        Map<String, String> cacheData = globalCache.getOrDefault(lookupEndpoint, new HashMap<>());
        
        // For list types, return all IDs
        if ("list".equalsIgnoreCase(rule.get("type"))) {
            if (!cacheData.isEmpty()) {
                return new ArrayList<>(cacheData.values());
            }
            return rule.get("default");
        }
        
       
        String sourceKey = rule.get("sourceKey");
        String path = (normPathsForType != null) ? normPathsForType.get(sourceKey) : null;
        Object extractedValue = extractValue(entityRawString, path, rule.get("default"));
        String lookupName = String.valueOf(extractedValue);
        
        
        String resolvedId = cacheData.get(lookupName);
        if (resolvedId == null) {
           
            if (!cacheData.isEmpty()) {
                resolvedId = cacheData.values().iterator().next();
            } else {
                resolvedId = rule.get("default");
            }
        }
        
        return resolvedId;
    }

    /**
     * Extracts a field value and applies transformation
     */
    private Object extractAndTransform(Map<String, String> rule, String entityRawString,
                                        Map<String, String> normPathsForType) {
        String sourceKey = rule.get("sourceKey");
        String path = (normPathsForType != null) ? normPathsForType.get(sourceKey) : null;
        
        Object rawVal = extractValue(entityRawString, path, rule.get("default"));
        
        // Apply transformation if specified
        String transform = rule.get("transform");
        if (transform != null && !transform.isEmpty()) {
            rawVal = TransformLibrary.execute(transform, rawVal);
        }
        
        return rawVal;
    }

    /**
     * Extracts a value from JSON using JSONPath
     */
    private Object extractValue(String json, String path, String defaultValue) {
        try {
            if (path == null || path.isEmpty()) {
                return defaultValue;
            }
            Object result = JsonPath.read(json, path);
            return (result == null) ? defaultValue : result;
        } catch (PathNotFoundException e) {
            return defaultValue;
        } catch (Exception e) {
            System.err.println("WARNING [MainEngine]: JSONPath extraction failed for path '" + path + "': " + e.getMessage());
            return defaultValue;
        }
    }

    /**
     * Pre-processes Freshping entities by analyzing URL scheme to determine monitor type.
     * Freshping encodes the protocol type in the URL field:
     *   https:// or http:// -> URL monitor (vendor-type "url")
     *   ws:// or wss://     -> WEBSOCKET monitor (vendor-type "websocket")
     *   icmp-ping://        -> PING monitor (vendor-type "ping")
     *   tcp://host:port     -> PORT monitor (vendor-type "tcp")
     *   udp://host:port     -> PORT monitor (vendor-type "udp")
     *   dns-resolve://      -> DNS monitor (vendor-type "dns")
     * 
     * Also extracts clean host and port values from the compound URL.
     */
    private JSONArray preprocessFreshpingEntities(JSONArray entities) {
        JSONArray processed = new JSONArray();
        
        for (int i = 0; i < entities.length(); i++) {
            JSONObject entity = entities.getJSONObject(i);
            String url = entity.optString("url", "").trim();
            String derivedType = "";
            String cleanUrl = url;
            
            System.out.println("DEBUG [MainEngine-Freshping]: Processing URL = " + url);
            
            if (url.startsWith("icmp-ping://")) {
                derivedType = "ping";
                // Extract just the host/IP: icmp-ping://8.8.8.8 -> 8.8.8.8
                cleanUrl = url.replace("icmp-ping://", "");
                entity.put("url", cleanUrl);
                
            } else if (url.startsWith("dns-resolve://")) {
                derivedType = "dns";
                // Extract domain: dns-resolve://www.test.com -> www.test.com
                cleanUrl = url.replace("dns-resolve://", "");
                entity.put("url", cleanUrl);
                
            } else if (url.startsWith("tcp://")) {
                derivedType = "tcp";
                // Extract host and port: tcp://www.google.com:8443
                String hostPort = url.replace("tcp://", "");
                String host = hostPort;
                String port = "80";
                if (hostPort.contains(":")) {
                    int lastColon = hostPort.lastIndexOf(':');
                    host = hostPort.substring(0, lastColon);
                    port = hostPort.substring(lastColon + 1);
                }
                entity.put("url", host);
                entity.put("_extracted_port", port);
                
            } else if (url.startsWith("udp://")) {
                derivedType = "udp";
                // Extract host and port: udp://8.8.8.8:53
                String hostPort = url.replace("udp://", "");
                String host = hostPort;
                String port = "53";
                if (hostPort.contains(":")) {
                    int lastColon = hostPort.lastIndexOf(':');
                    host = hostPort.substring(0, lastColon);
                    port = hostPort.substring(lastColon + 1);
                }
                entity.put("url", host);
                entity.put("_extracted_port", port);
                
            } else if (url.startsWith("ws://") || url.startsWith("wss://")) {
                derivedType = "websocket";
                // Keep the full websocket URL as-is for Site24x7
                
            } else if (url.startsWith("http://") || url.startsWith("https://")) {
                derivedType = "url";
                // Keep the full HTTP URL as-is for Site24x7
                
            } else {
                // Default: treat as URL
                derivedType = "url";
                System.out.println("DEBUG [MainEngine-Freshping]: Unknown URL scheme, defaulting to 'url': " + url);
            }
            
            // Inject the derived type field so determineFrameworkType() can find it
            entity.put("type", derivedType);
            
            System.out.println("DEBUG [MainEngine-Freshping]: Entity '" + entity.optString("name", "unknown") 
                    + "' -> type='" + derivedType + "', cleaned url='" + entity.optString("url") + "'");
            
            processed.put(entity);
        }
        
        return processed;
    }

    /**
     * Pre-processes Custom Monitor Tool entities.
     * The custom tool only has REST API monitors. The response format is:
     * [{"name":"zs school","url":"https://zs.com","method":"GET","frequency":1}]
     * 
     * Since there's no "type" field, we derive the type from the HTTP method field.
     * All monitors map to REST_API type in Site24x7.
     */
    private JSONArray preprocessCustomMonitorEntities(JSONArray entities) {
        JSONArray processed = new JSONArray();
        
        for (int i = 0; i < entities.length(); i++) {
            JSONObject entity = entities.getJSONObject(i);
            
            // The custom tool's method field (GET, POST, etc.) is used as the vendor type
            String method = entity.optString("method", "GET").toLowerCase().trim();
            
            System.out.println("DEBUG [MainEngine-CustomMonitor]: Processing entity '" 
                    + entity.optString("name", "unknown") + "' method=" + method);
            
            // Inject type field so determineFrameworkType() can map it via the type bridge
            entity.put("type", method);
            
            // Convert frequency from minutes to seconds so the shared "seconds-to-minutes" 
            // transform in site24x7-mappings.xml works correctly for this vendor
            int freqMinutes = entity.optInt("frequency", 1);
            entity.put("frequency", freqMinutes * 60);
            
            processed.put(entity);
        }
        
        System.out.println("DEBUG [MainEngine-CustomMonitor]: Processed " + processed.length() + " entities");
        return processed;
    }

    /**
     * Loads lookup data from Site24x7 API into cache
     */
    private void loadCacheFromApi(String url, Map<String, String> headers, 
                                   String endpoint, Map<String, String> rule) {
        System.out.println("DEBUG [MainEngine]: Loading cache from: " + url);
        
        try {
            String resp = GenericClient.fetch(url, headers);
            String responsePath = rule.getOrDefault("responsePath", "$.data");
            String nameKey = rule.get("matchOn");
            String idKey = rule.get("idField");
            
            List<Map<String, Object>> items = JsonPath.read(resp, responsePath);

            Map<String, String> subCache = new HashMap<>();
            for (Map<String, Object> item : items) {
                String key = String.valueOf(item.get(nameKey));
                String val = String.valueOf(item.get(idKey));
                subCache.put(key, val);
            }
            
            System.out.println("DEBUG [MainEngine]: Cache loaded for '" + endpoint + "' with " + subCache.size() + " entries");
            globalCache.put(endpoint, subCache);
            
        } catch (Exception e) {
            System.err.println("WARNING [MainEngine]: Failed to load cache for '" + endpoint + "': " + e.getMessage());
            globalCache.put(endpoint, new HashMap<>());
        }
    }
}
