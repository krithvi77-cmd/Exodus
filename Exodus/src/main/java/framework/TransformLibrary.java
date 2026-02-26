package framework;

import java.util.HashMap;

import java.util.Map;
import java.util.function.Function;

public class TransformLibrary {

    private static final Map<String, Function<Object, Object>> REGISTRY = new HashMap<>();

    static {
       
    	REGISTRY.put("seconds-to-minutes", val -> {
    	    try {
    	        if (val == null) return 1; 
    	        
    	        int seconds = Integer.parseInt(val.toString());
    	        int inputMinutes = seconds / 60;
    	        
    	        int[] allowedIntervals = {1, 5, 10, 15, 30, 60};
    	        
    	        int closest = allowedIntervals[0];
    	        int minDifference = Math.abs(inputMinutes - closest);
    	        
    	        for (int interval : allowedIntervals) {
    	            int diff = Math.abs(inputMinutes - interval);
    	            if (diff < minDifference) {
    	                minDifference = diff;
    	                closest = interval;
    	            }
    	        }
    	        return closest;
    	    } catch (Exception e) { 
    	        return 1;
    	    }
    	});
    	
    	
    

        // Custom Monitor Tool: frequency is already in minutes, just snap to nearest allowed interval
        REGISTRY.put("minutes-to-minutes", val -> {
            try {
                if (val == null) return 1;
                int inputMinutes = Integer.parseInt(val.toString().trim());
                int[] allowedIntervals = {1, 5, 10, 15, 30, 60};
                int closest = allowedIntervals[0];
                int minDifference = Math.abs(inputMinutes - closest);
                for (int interval : allowedIntervals) {
                    int diff = Math.abs(inputMinutes - interval);
                    if (diff < minDifference) {
                        minDifference = diff;
                        closest = interval;
                    }
                }
                return closest;
            } catch (Exception e) {
                return 1;
            }
        });

        REGISTRY.put("ensure-int", val -> {
            try {
                if (val == null) return 0;
                return Integer.parseInt(val.toString().trim());
            } catch (Exception e) { return 0; }
        });

        REGISTRY.put("seconds-to-minutes-min5", val -> {
            try {
                if (val == null) return "5";
                int seconds = Integer.parseInt(val.toString());
                int inputMinutes = seconds / 60;
                int[] allowedIntervals = {5, 10, 15, 30, 60};
                int closest = allowedIntervals[0];
                int minDifference = Math.abs(inputMinutes - closest);
                for (int interval : allowedIntervals) {
                    int diff = Math.abs(inputMinutes - interval);
                    if (diff < minDifference) {
                        minDifference = diff;
                        closest = interval;
                    }
                }
                return String.valueOf(closest);
            } catch (Exception e) {
                return "5";
            }
        });

        REGISTRY.put("ms-to-seconds", val -> {
            try {
                return (val == null) ? 0 : Integer.parseInt(val.toString()) / 1000;
            } catch (Exception e) { return 0; }
        });

        REGISTRY.put("prefix-test", val -> (val == null) ? "TEST_UNKNOWN" : "TEST_" + val.toString());
        

        REGISTRY.put("to-uppercase", val -> (val == null) ? "GET" : val.toString().toUpperCase());

        // Convert full HTTP method name to Site24x7's short form (GET->G, POST->P, PUT->U, DELETE->D, HEAD->H, PATCH->A)
        REGISTRY.put("http-method-short", val -> {
            if (val == null) return "G";
            String method = val.toString().toUpperCase().trim();
            switch (method) {
                case "GET":    return "G";
                case "POST":   return "P";
                case "PUT":    return "U";
                case "DELETE":  return "D";
                case "HEAD":   return "H";
                case "PATCH":  return "A";
                case "OPTIONS": return "G";
                // Already in short form
                case "G": case "P": case "U": case "D": case "H": case "A":
                    return method;
                default: return "G";
            }
        });

        // Freshping: Extract host from protocol://host:port URL format
        REGISTRY.put("extract-host-from-url", val -> {
            if (val == null) return "";
            String s = val.toString().trim();
            // Remove known protocol prefixes
            s = s.replaceAll("^(https?|wss?|tcp|udp|icmp-ping|dns-resolve)://", "");
            // Remove port suffix if present
            if (s.contains(":")) {
                s = s.substring(0, s.lastIndexOf(':'));
            }
            // Remove trailing slashes and paths
            if (s.contains("/")) {
                s = s.substring(0, s.indexOf('/'));
            }
            return s;
        });

        // Freshping: Extract port from protocol://host:port URL format
        REGISTRY.put("extract-port-from-url", val -> {
            if (val == null) return "80";
            String s = val.toString().trim();
            // Remove known protocol prefixes
            s = s.replaceAll("^(https?|wss?|tcp|udp|icmp-ping|dns-resolve)://", "");
            // Extract port if present
            if (s.contains(":")) {
                String port = s.substring(s.lastIndexOf(':') + 1);
                // Remove any trailing path
                if (port.contains("/")) {
                    port = port.substring(0, port.indexOf('/'));
                }
                try {
                    Integer.parseInt(port);
                    return port;
                } catch (NumberFormatException e) {
                    return "80";
                }
            }
            return "80";
        });

        // Freshping: Extract domain from dns-resolve://domain URL
        REGISTRY.put("extract-domain-from-url", val -> {
            if (val == null) return "";
            String s = val.toString().trim();
            s = s.replaceAll("^dns-resolve://", "");
            s = s.replaceAll("^(https?|wss?|tcp|udp|icmp-ping)://", "");
            if (s.contains("/")) {
                s = s.substring(0, s.indexOf('/'));
            }
            if (s.contains(":")) {
                s = s.substring(0, s.lastIndexOf(':'));
            }
            return s;
        });
    }
    
    
    
    public static Object execute(String functionName, Object value) {
        if (functionName == null || functionName.trim().isEmpty()) {
            return value;
        }

        Function<Object, Object> transform = REGISTRY.get(functionName);
        
        if (transform == null) {
            System.err.println("[WARN] Transform function not found: " + functionName);
            return value; 
        }

        return transform.apply(value);
    }
}