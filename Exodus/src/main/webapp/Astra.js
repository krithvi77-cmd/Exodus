/**
 * AstraMigrate Enterprise - Frontend Controller
 * ==============================================
 * 
 * Enterprise-grade entity migration tool with dynamic table rendering
 * driven by XML configuration. No hardcoded tables - everything is
 * dynamically generated from server response and table-config XML.
 * 
 * @version 2.0.0
 * @author AstraMigrate Team
 */

'use strict';

// ============================================================================
// ENTERPRISE CONFIGURATION
// ============================================================================
const AstraConfig = {
    BASE_URL: window.location.origin + window.location.pathname.substring(0, window.location.pathname.lastIndexOf('/')),
    API_TIMEOUT: 30000,
    MAX_RETRIES: 3,
    DEBUG_MODE: true,
    
    // Table display configuration (fallback if XML not loaded)
    TABLE_CONFIG: {
        'REST_API': {
            displayName: 'REST API Entities',
            
            columns: [
                { field: 'display_name', label: 'Entity Name', editable: true },
                { field: 'website', label: 'URL/Endpoint', editable: true },
                { field: 'http_method', label: 'Method', editable: true },
                { field: 'check_frequency', label: 'Interval (min)', editable: true }
            ]
        },
        'RESTAPI': {
            displayName: 'REST API Entities',
            
            columns: [
                { field: 'display_name', label: 'Entity Name', editable: true },
                { field: 'website', label: 'URL/Endpoint', editable: true },
                { field: 'http_method', label: 'Method', editable: true },
                { field: 'check_frequency', label: 'Interval (min)', editable: true }
            ]
        },
        'URL': {
            displayName: 'URL/Website Entities',
            
            columns: [
                { field: 'display_name', label: 'Entity Name', editable: true },
                { field: 'website', label: 'Website URL', editable: true },
                { field: 'check_frequency', label: 'Interval (min)', editable: true }
            ]
        },
'WEBSOCKET': {
            displayName: 'WebSocket Entities',

            columns: [
                { field: 'display_name', label: 'Entity Name', editable: true },
                { field: 'websocket', label: 'WebSocket URL', editable: true },
                { field: 'check_frequency', label: 'Interval (min)', editable: true }
            ]
        },        'SSL_CERT': {
            displayName: 'SSL Certificate Entities',
           
            columns: [
                { field: 'display_name', label: 'Entity Name', editable: true },
                { field: 'website', label: 'Host', editable: true },
                { field: 'port', label: 'Port', editable: true },
                { field: 'check_frequency', label: 'Interval (min)', editable: true }
            ]
        },
        'DNS': {
            displayName: 'DNS Entities',
            
            columns: [
                { field: 'display_name', label: 'Entity Name', editable: true },
                { field: 'domain_name', label: 'Domain', editable: true },
                { field: 'dns_host', label: 'DNS Server', editable: true },
                { field: 'check_frequency', label: 'Interval (min)', editable: true }
            ]
        },
        'PORT': {
            displayName: 'Port/TCP Entities',
            
            columns: [
                { field: 'display_name', label: 'Entity Name', editable: true },
                { field: 'host_name', label: 'Host', editable: true },
                { field: 'port', label: 'Port', editable: true },
                { field: 'check_frequency', label: 'Interval (min)', editable: true }
            ]
        },
        'PING': {
            displayName: 'Ping Entities',
           
            columns: [
                { field: 'display_name', label: 'Entity Name', editable: true },
                { field: 'host_name', label: 'Host/IP', editable: true },
                { field: 'check_frequency', label: 'Interval (min)', editable: true }
            ]
        }
    },
    
    // Hidden fields that should not appear in tables
    HIDDEN_FIELDS: [
        'threshold_profile_id',
        'user_group_ids', 
        'location_profile_id',
        'notification_profile_id',
        '__idx',
        '__originalIndex',
        'type'
    ],
    
    // Lookup fields that need dropdown selectors
    LOOKUP_FIELDS: {
        'location_profile_id': { dataKey: 'locations', labelField: 'profile_name', valueField: 'profile_id' },
        'notification_profile_id': { dataKey: 'notifications', labelField: 'profile_name', valueField: 'profile_id' },
        'user_group_ids': { dataKey: 'groups', labelField: 'display_name', valueField: 'user_group_id' }
    }
};

// ============================================================================
// STATE MANAGEMENT
// ============================================================================
class AstraState {
    constructor() {
        this.currentStep = 1;
        this.selectedVendor = null;
        this.fetchedData = null;
        this.lookupData = {};
        this.tableConfig = { ...AstraConfig.TABLE_CONFIG };
    }
    
    reset() {
        this.currentStep = 1;
        this.selectedVendor = null;
        this.fetchedData = null;
        this.lookupData = {};
    }
}

const state = new AstraState();

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================
const Utils = {
    log: (level, message, data = null) => {
        if (!AstraConfig.DEBUG_MODE && level === 'debug') return;
        const timestamp = new Date().toISOString();
        const prefix = `[Astra ${level.toUpperCase()}] ${timestamp}:`;
        if (data) {
            console[level === 'error' ? 'error' : 'log'](prefix, message, data);
        } else {
            console[level === 'error' ? 'error' : 'log'](prefix, message);
        }
    },
    
    escapeHtml: (text) => {
        if (text === null || text === undefined) return '';
        const div = document.createElement('div');
        div.textContent = String(text);
        return div.innerHTML;
    },
    
    formatFieldLabel: (field) => {
        return field
            .replace(/_/g, ' ')
            .replace(/([A-Z])/g, ' $1')
            .split(' ')
            .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
            .join(' ')
            .trim();
    },
    
    deepClone: (obj) => {
        return JSON.parse(JSON.stringify(obj));
    },
    
    debounce: (func, wait) => {
        let timeout;
        return function executedFunction(...args) {
            const later = () => {
                clearTimeout(timeout);
                func(...args);
            };
            clearTimeout(timeout);
            timeout = setTimeout(later, wait);
        };
    }
};

// ============================================================================
// API SERVICE
// ============================================================================
const ApiService = {
    async fetch(endpoint, payload, options = {}) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), options.timeout || AstraConfig.API_TIMEOUT);
        
        try {
            Utils.log('debug', `API Request: ${endpoint}`, payload);
            
            const response = await fetch(`${AstraConfig.BASE_URL}/${endpoint}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
                signal: controller.signal
            });
            
            clearTimeout(timeoutId);
            
            if (!response.ok) {
                const errorText = await response.text();
                throw new Error(errorText || `HTTP ${response.status}`);
            }
            
            const data = await response.json();
            Utils.log('debug', `API Response: ${endpoint}`, data);
            return data;
            
        } catch (error) {
            clearTimeout(timeoutId);
            if (error.name === 'AbortError') {
                throw new Error('Request timeout - please try again');
            }
            throw error;
        }
    }
};

// ============================================================================
// TABLE RENDERER (ENTERPRISE DYNAMIC TABLES)
// ============================================================================
const TableRenderer = {
    /**
     * Renders all entity tables dynamically based on entity types
     * @param {Object} data - The fetched data containing entities and lookup data
     */
    renderAllTables(data) {
        const wrapper = document.getElementById('entitiesTableWrapper');
        if (!wrapper) {
            Utils.log('error', 'Entity table wrapper not found');
            return;
        }
        
        wrapper.innerHTML = '';
        
        // Hide global metadata filters
        const globalFilters = document.getElementById('globalMetadataFilters');
        if (globalFilters) {
            globalFilters.style.display = 'none';
        }
        
        // Store lookup data for later use
        state.lookupData = {
            locations: data.locations || [],
            notifications: data.notifications || [],
            groups: data.groups || []
        };
        
        Utils.log('debug', 'Lookup data loaded:', {
            locations: state.lookupData.locations.length,
            notifications: state.lookupData.notifications.length,
            groups: state.lookupData.groups.length
        });
        
        const entities = data.entities || [];
        if (entities.length === 0) {
            wrapper.innerHTML = this.renderEmptyState();
            return;
        }
        
        // Group entities by type
        const groupedEntities = this.groupEntitiesByType(entities);
        
        Utils.log('info', 'Entity types found:', Object.keys(groupedEntities));
        Utils.log('info', 'Entity counts by type:', 
            Object.entries(groupedEntities).map(([type, mons]) => `${type}: ${mons.length}`).join(', '));
        
        // Render summary header
        const summaryHeader = this.renderSummaryHeader(entities.length, Object.keys(groupedEntities).length);
        wrapper.appendChild(summaryHeader);
        
        // Render each entity type as a separate table
        Object.entries(groupedEntities).forEach(([entityType, typeEntities]) => {
            const tableSection = this.renderEntityTypeTable(entityType, typeEntities);
            wrapper.appendChild(tableSection);
        });
        
        // Attach event listeners
        this.attachTableEventListeners(wrapper);
    },
    
    /**
     * Renders summary header with counts
     */
    renderSummaryHeader(totalEntities, typeCount) {
        const header = document.createElement('div');
        header.className = 'entities-summary-header';
        header.innerHTML = `
            <div class="summary-stats">
                <div class="stat-item">
                    <span class="stat-value">${totalEntities}</span>
                    <span class="stat-label">Total Entities</span>
                </div>
                <div class="stat-item">
                    <span class="stat-value">${typeCount}</span>
                    <span class="stat-label">Entity Types</span>
                </div>
                <div class="stat-item">
                    <span class="stat-value" id="selectedCount">${totalEntities}</span>
                    <span class="stat-label">Selected</span>
                </div>
            </div>
            <div class="summary-actions">
                <button class="btn-secondary select-all-global" id="selectAllGlobal">
                    Select All
                </button>
                <button class="btn-secondary deselect-all-global" id="deselectAllGlobal">
                    Deselect All
                </button>
            </div>
        `;
        return header;
    },
    
    /**
     * Groups entities by their type field
     */
    groupEntitiesByType(entities) {
        return entities.reduce((groups, entity, index) => {
            // Get the type from the entity - use 'type' field which contains Site24x7 type
            const entityType = (entity.type || 'UNKNOWN').toUpperCase();
            
            if (!groups[entityType]) {
                groups[entityType] = [];
            }
            
            // Store original index for reference
            groups[entityType].push({
                ...entity,
                __originalIndex: index
            });
            
            return groups;
        }, {});
    },
    
    /**
     * Renders a single entity type table
     */
    renderEntityTypeTable(entityType, entities) {
        const section = document.createElement('div');
        section.className = 'entity-type-section';
        section.dataset.entityType = entityType;
        
        // Get table configuration for this type
        const config = state.tableConfig[entityType] || this.generateDefaultConfig(entityType, entities);
        
        Utils.log('debug', `Rendering table for ${entityType} with config:`, config);
        
        // Create section header
        const header = document.createElement('div');
        header.className = 'entity-type-header';
        header.innerHTML = `
            <div class="entity-type-title">
                <h3>${config.displayName || entityType}</h3>
                <span class="entity-count-badge">${entities.length}</span>
            </div>
            <div class="entity-type-actions">
                <label class="select-all-label">
                    <input type="checkbox" class="type-select-all" checked>
                    <span>Select All ${entityType}</span>
                </label>
                <button class="btn-icon collapse-btn" title="Collapse">
                    <span>▼</span>
                </button>
            </div>
        `;
        section.appendChild(header);
        
        // Create table wrapper
        const tableWrapper = document.createElement('div');
        tableWrapper.className = 'type-table-wrapper';
        
        // Build table
        const table = document.createElement('table');
        table.className = 'entities-table enterprise-table';
        table.innerHTML = this.buildTableHeader(config.columns, entityType);
        table.innerHTML += this.buildTableBody(entities, config.columns);
        
        tableWrapper.appendChild(table);
        section.appendChild(tableWrapper);
        
        return section;
    },
    
    /**
     * Generates default column configuration from entity data
     */
    generateDefaultConfig(entityType, entities) {
        if (entities.length === 0) {
            return {
                displayName: entityType + ' Entities',
                columns: []
            };
        }
        
        // Extract all unique keys from entities
        const allKeys = new Set();
        entities.forEach(m => {
            Object.keys(m).forEach(k => {
                if (!AstraConfig.HIDDEN_FIELDS.includes(k)) {
                    allKeys.add(k);
                }
            });
        });
        
        // Prioritize important fields
        const priorityFields = ['display_name', 'website', 'host_name', 'domain_name', 'http_method', 'check_frequency', 'port', 'timeout'];
        const sortedKeys = [...allKeys].sort((a, b) => {
            const aIdx = priorityFields.indexOf(a);
            const bIdx = priorityFields.indexOf(b);
            if (aIdx !== -1 && bIdx !== -1) return aIdx - bIdx;
            if (aIdx !== -1) return -1;
            if (bIdx !== -1) return 1;
            return a.localeCompare(b);
        });
        
        // Limit columns to prevent overcrowding
        const limitedKeys = sortedKeys.slice(0, 5);
        
        return {
            displayName: Utils.formatFieldLabel(entityType) + ' Entities',
            columns: limitedKeys.map(key => ({
                field: key,
                label: Utils.formatFieldLabel(key),
                editable: true
            }))
        };
    },
 
    
    /**
     * Builds table header HTML
     */
    buildTableHeader(columns, entityType) {
        let html = '<thead><tr>';
        html += '<th class="checkbox-col"><input type="checkbox" class="table-select-all" checked title="Select all in this table"></th>';
        
        // Add type column first
        html += `<th class="type-col">Type</th>`;
        
        // Add configured columns
        columns.forEach(col => {
            html += `<th>${Utils.escapeHtml(col.label)}</th>`;
        });
        
        // Add lookup columns (Location, Notification, Group)
        html += '<th>Location Profile</th>';
        html += '<th>Notification Profile</th>';
        html += '<th>User Group</th>';
        html += '<th class="action-col">Actions</th>';
        html += '</tr></thead>';
        
        return html;
    },
    
    /**
     * Builds table body HTML
     */
    buildTableBody(entities, columns) {
        let html = '<tbody>';
        
        entities.forEach((entity, idx) => {
            const originalIndex = entity.__originalIndex !== undefined ? entity.__originalIndex : idx;
            const entityType = entity.type || 'UNKNOWN';
            
            html += `<tr data-index="${originalIndex}" data-type="${entityType}">`;
            
            // Checkbox
            html += '<td class="checkbox-col"><input type="checkbox" class="mon-select" checked></td>';
            
            // Type badge
            html += `<td class="type-col"><span class="type-badge type-${entityType.toLowerCase()}">${entityType}</span></td>`;
            
            // Data columns from config
            columns.forEach(col => {
                const value = entity[col.field] !== undefined ? entity[col.field] : '';
                const displayValue = typeof value === 'object' ? JSON.stringify(value) : value;
                
                if (col.editable !== false) {
                    html += `<td class="editable-cell">
                        <input type="text" 
                            class="dynamic-table-input" 
                            data-field="${col.field}" 
                            value="${Utils.escapeHtml(displayValue)}"
                            placeholder="Enter ${col.label}">
                    </td>`;
                } else {
                    html += `<td class="readonly-cell">${Utils.escapeHtml(displayValue)}</td>`;
                }
            });
            
            // Lookup dropdowns
            html += this.buildLookupCell('location_profile_id', entity.location_profile_id);
            html += this.buildLookupCell('notification_profile_id', entity.notification_profile_id);
            html += this.buildLookupCell('user_group_ids', 
                Array.isArray(entity.user_group_ids) ? entity.user_group_ids[0] : entity.user_group_ids);
            
            // Actions
            html += `<td class="action-col">
                <button class="btn-icon view-details-btn" data-index="${originalIndex}" title="View Full Details">
                    View
                </button>
            </td>`;
            
            html += '</tr>';
        });
        
        html += '</tbody>';
        return html;
    },
    
    /**
     * Builds lookup dropdown cell
     */
    buildLookupCell(fieldName, currentValue) {
        const lookupConfig = AstraConfig.LOOKUP_FIELDS[fieldName];
        if (!lookupConfig) {
            return '<td>-</td>';
        }
        
        const data = state.lookupData[lookupConfig.dataKey] || [];
        
        if (data.length === 0) {
            return `<td class="lookup-cell"><span class="no-data">No data</span></td>`;
        }
        
        let html = `<td class="lookup-cell">
            <select class="row-lookup-cell table-select-custom" data-lookup="${lookupConfig.dataKey}" data-field="${fieldName}">`;
        
        data.forEach(item => {
            const value = item[lookupConfig.valueField];
            const label = item[lookupConfig.labelField];
            const selected = String(value) === String(currentValue) ? 'selected' : '';
            html += `<option value="${Utils.escapeHtml(value)}" ${selected}>${Utils.escapeHtml(label)}</option>`;
        });
        
        html += '</select></td>';
        return html;
    },
    
    /**
     * Renders empty state
     */
    renderEmptyState() {
        return `
            <div class="empty-state">
                <h3>No Entities Found</h3>
                <p>No entities were fetched from the source vendor. Please verify your credentials and try again.</p>
            </div>
        `;
    },
    
    /**
     * Attaches event listeners to rendered tables
     */
    attachTableEventListeners(wrapper) {
        // Global select/deselect all
        document.getElementById('selectAllGlobal')?.addEventListener('click', () => {
            wrapper.querySelectorAll('.mon-select').forEach(cb => cb.checked = true);
            wrapper.querySelectorAll('.table-select-all, .type-select-all').forEach(cb => cb.checked = true);
            this.updateGlobalCount();
        });
        
        document.getElementById('deselectAllGlobal')?.addEventListener('click', () => {
            wrapper.querySelectorAll('.mon-select').forEach(cb => cb.checked = false);
            wrapper.querySelectorAll('.table-select-all, .type-select-all').forEach(cb => cb.checked = false);
            this.updateGlobalCount();
        });
        
        // Collapse buttons
        wrapper.querySelectorAll('.collapse-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const section = e.currentTarget.closest('.entity-type-section');
                const tableWrapper = section.querySelector('.type-table-wrapper');
                const isCollapsed = tableWrapper.style.display === 'none';
                
                tableWrapper.style.display = isCollapsed ? 'block' : 'none';
                e.currentTarget.querySelector('span').textContent = isCollapsed ? '' : '';
            });
        });
        
        // Type-level select all
        wrapper.querySelectorAll('.type-select-all').forEach(checkbox => {
            checkbox.addEventListener('change', (e) => {
                const section = e.target.closest('.entity-type-section');
                const tableCheckbox = section.querySelector('.table-select-all');
                const rowCheckboxes = section.querySelectorAll('.mon-select');
                
                if (tableCheckbox) tableCheckbox.checked = e.target.checked;
                rowCheckboxes.forEach(cb => cb.checked = e.target.checked);
                
                this.updateGlobalCount();
            });
        });
        
        // Table-level select all
        wrapper.querySelectorAll('.table-select-all').forEach(checkbox => {
            checkbox.addEventListener('change', (e) => {
                const table = e.target.closest('table');
                const section = e.target.closest('.entity-type-section');
                const rowCheckboxes = table.querySelectorAll('.mon-select');
                
                rowCheckboxes.forEach(cb => cb.checked = e.target.checked);
                
                // Sync type-level checkbox
                const typeCheckbox = section.querySelector('.type-select-all');
                if (typeCheckbox) typeCheckbox.checked = e.target.checked;
                
                this.updateGlobalCount();
            });
        });
        
        // Individual row checkboxes
        wrapper.querySelectorAll('.mon-select').forEach(checkbox => {
            checkbox.addEventListener('change', () => {
                this.updateGlobalCount();
            });
        });
        
        // View details buttons
        wrapper.querySelectorAll('.view-details-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const index = parseInt(e.currentTarget.dataset.index);
                const entity = state.fetchedData?.entities?.[index];
                if (entity) {
                    showEntityDetailsEditor(entity, index);
                }
            });
        });
    },
    
    /**
     * Updates the global selected count
     */
    updateGlobalCount() {
        const allSelected = document.querySelectorAll('.mon-select:checked').length;
        const countElement = document.getElementById('selectedCount');
        if (countElement) {
            countElement.textContent = allSelected;
        }
    }
};

// ============================================================================
// MIGRATION CONTROLLER
// ============================================================================
const MigrationController = {
    /**
     * Gets selected entities for migration with all edits applied
     */
    getSelectedEntities() {
        const selected = [];
        const rows = document.querySelectorAll('#entitiesTableWrapper tbody tr');
        
        rows.forEach(row => {
            const checkbox = row.querySelector('.mon-select');
            if (!checkbox || !checkbox.checked) return;
            
            const index = parseInt(row.dataset.index);
            if (!state.fetchedData || !state.fetchedData.entities[index]) {
                Utils.log('warn', 'Entity not found at index:', index);
                return;
            }
            
            // Clone the original entity
            const entity = Utils.deepClone(state.fetchedData.entities[index]);
            
            // Apply all edits from input fields
            row.querySelectorAll('.dynamic-table-input').forEach(input => {
                const field = input.dataset.field;
                if (field) {
                    entity[field] = input.value;
                }
            });
            
            // Apply lookup selections
            row.querySelectorAll('.row-lookup-cell').forEach(select => {
                const field = select.dataset.field;
                const value = select.value;
                
                if (field === 'user_group_ids') {
                    entity[field] = [value];
                } else if (field) {
                    entity[field] = value;
                }
            });
            
            // Remove internal tracking fields
            delete entity.__originalIndex;
            delete entity.__idx;
            
            selected.push(entity);
        });
        
        Utils.log('info', `Total entities selected for migration: ${selected.length}`);
        Utils.log('debug', 'Migration payload:', JSON.stringify(selected, null, 2));
        
        return selected;
    }
};

// ============================================================================
// UI CONTROLLER
// ============================================================================
const UIController = {
    elements: {},
    
    init() {
        this.cacheElements();
        this.attachEventListeners();
        this.updateStepDisplay();
        Utils.log('info', 'AstraMigrate Enterprise UI initialized');
    },
    
    cacheElements() {
        this.elements = {
            modal: document.getElementById('migrationModal'),
            startBtn: document.getElementById('startMigrationBtn'),
            nextBtn: document.getElementById('nextBtn'),
            backBtn: document.getElementById('backBtn'),
            closeModal: document.getElementById('closeModal'),
            progressFill: document.getElementById('progressFill')
        };
    },
    
    attachEventListeners() {
        // Start migration button
        this.elements.startBtn?.addEventListener('click', () => {
            this.elements.modal?.classList.add('active');
            state.currentStep = 1;
            this.updateStepDisplay();
        });
        
        // Close modal
        this.elements.closeModal?.addEventListener('click', () => {
            this.elements.modal?.classList.remove('active');
        });
        
        // Vendor selection
        document.querySelectorAll('.vendor-card').forEach(card => {
            card.addEventListener('click', () => {
                if (card.dataset.status === 'UnAvailable') return;
                
                document.querySelectorAll('.vendor-card').forEach(c => c.classList.remove('selected'));
                card.classList.add('selected');
                state.selectedVendor = card.dataset.vendor;
                Utils.log('info', 'Selected vendor:', state.selectedVendor);
            });
        });
        
        // Next button
        this.elements.nextBtn?.addEventListener('click', () => this.handleNext());
        
        // Back button
        this.elements.backBtn?.addEventListener('click', () => {
            state.currentStep--;
            this.updateStepDisplay();
        });
    },
    
    async handleNext() {
        const btn = this.elements.nextBtn;
        const originalText = btn.textContent;
        
        try {
            btn.disabled = true;
            
            switch (state.currentStep) {
                case 1:
                    await this.handleStep1();
                    break;
                case 2:
                    await this.handleStep2();
                    break;
                case 3:
                    await this.handleStep3();
                    break;
                case 4:
                    await this.handleStep4();
                    break;
            }
            
            this.updateStepDisplay();
            
        } catch (error) {
            Utils.log('error', 'Step error:', error);
            alert('Error: ' + error.message);
        } finally {
            btn.disabled = false;
            btn.textContent = state.currentStep === 4 ? 'Migrate' : 'Next';
        }
    },
    
    async handleStep1() {
        this.elements.nextBtn.textContent = 'Authenticating...';
        
        const payload = {
            dc_region: document.getElementById('dcRegion')?.value || 'in',
            client_id: document.getElementById('clientId')?.value,
            client_secret: document.getElementById('clientSecret')?.value,
            refresh_token: document.getElementById('refreshToken')?.value
        };
        
        if (!payload.client_id || !payload.client_secret || !payload.refresh_token) {
            throw new Error('Please fill in all Site24x7 credentials');
        }
        
        Utils.log('info', 'Authenticating with Site24x7...', { dc_region: payload.dc_region });
        
        await ApiService.fetch('AuthSite24x7', payload);
        
        Utils.log('info', 'Site24x7 authentication successful');
        state.currentStep = 2;
    },
    
    async handleStep2() {
        if (!state.selectedVendor) {
            throw new Error('Please select a source vendor');
        }
        
        this.elements.nextBtn.textContent = 'Loading...';
        
        Utils.log('info', 'Getting credential requirements for:', state.selectedVendor);
        
        const requirements = await ApiService.fetch('getvendorname', { vendor: state.selectedVendor });
        
        // Build dynamic credentials form
        const container = document.getElementById('dynamicCredentials');
        container.innerHTML = `
            <div class="credentials-header">
                <h3>${state.selectedVendor.toUpperCase()} Credentials</h3>
                <p>Enter your ${state.selectedVendor} API credentials to fetch entities</p>
            </div>
        `;
        
        requirements.forEach(key => {
            const label = key === 'domain' 
                ? `${state.selectedVendor.charAt(0).toUpperCase() + state.selectedVendor.slice(1)} Site` 
                : Utils.formatFieldLabel(key);
            
            const isSecret = key.toLowerCase().includes('key') || key.toLowerCase().includes('secret');
            
            container.innerHTML += `
                <div class="form-group">
                    <label class="form-label">${label}</label>
                    <input type="${isSecret ? 'password' : 'text'}" 
                           class="form-input vendor-input" 
                           id="${key}" 
                           placeholder="Enter ${label}"
                           autocomplete="off">
                </div>
            `;
        });
        
        state.currentStep = 3;
    },
    
    async handleStep3() {
        this.elements.nextBtn.textContent = 'Fetching Entities...';
        
        const payload = { vendor: state.selectedVendor };
        document.querySelectorAll('.vendor-input').forEach(input => {
            payload[input.id] = input.value;
        });
        
        // Validate all fields are filled
        const emptyFields = Object.entries(payload)
            .filter(([key, value]) => key !== 'vendor' && !value)
            .map(([key]) => key);
        
        if (emptyFields.length > 0) {
            throw new Error(`Please fill in: ${emptyFields.join(', ')}`);
        }
        
        Utils.log('info', 'Fetching entities from', state.selectedVendor);
        
        state.fetchedData = await ApiService.fetch('FetchEntities', payload);
        
        Utils.log('info', 'Entities fetched successfully:', {
            totalEntities: state.fetchedData.entities?.length || 0,
            locations: state.fetchedData.locations?.length || 0,
            notifications: state.fetchedData.notifications?.length || 0,
            groups: state.fetchedData.groups?.length || 0
        });
        
        // Render dynamic tables
        TableRenderer.renderAllTables(state.fetchedData);
        
        state.currentStep = 4;
    },
    
    async handleStep4() {
        const selected = MigrationController.getSelectedEntities();
        
        if (selected.length === 0) {
            throw new Error('Please select at least one entity to migrate');
        }
        
        this.elements.nextBtn.textContent = `Migrating ${selected.length} entities...`;
        
        Utils.log('info', `Starting migration of ${selected.length} entities`);
        
        // Store selected entities for reference
        state.selectedForMigration = selected;
        
        // Call migration API
        const migrationResults = await ApiService.fetch('MigrateAction', selected);
        
        Utils.log('info', 'Migration completed', migrationResults);
        
        // Store migration results
        state.migrationResults = migrationResults;
        
        // Render migration summary
        this.renderMigrationSummary(selected, migrationResults);
        
        state.currentStep = 5;
    },
    
    /**
     * Renders comprehensive migration summary with success/failure details
     */
    renderMigrationSummary(entities, results) {
        const summaryContainer = document.getElementById('migrationSummaryContainer');
        if (!summaryContainer) return;
        
        // Parse results
        const successList = [];
        const failedList = [];
        
        results.forEach((result, idx) => {
            const entity = entities[idx];
            if (result.status === 'SUCCESS') {
                successList.push({ entity, result, index: idx });
            } else {
                failedList.push({ entity, result, index: idx });
            }
        });
        
        const totalCount = results.length;
        const successCount = successList.length;
        const failedCount = failedList.length;
        
        Utils.log('info', `Migration Summary: ${successCount} success, ${failedCount} failed out of ${totalCount}`);
        
        // Build summary HTML
        summaryContainer.innerHTML = `
            <div class="migration-summary-header">
                <h2>Migration Summary</h2>
                <p>Review the results of your migration to Site24x7</p>
               
            </div>
            
            <div class="summary-stats-grid">
                <div class="stat-card stat-total">
                    <div class="stat-icon">Total</div>
                    <div class="stat-info">
                        <div class="stat-value">${totalCount}</div>
                      
                    </div>
                </div>
                <div class="stat-card stat-success">
                    <div class="stat-icon">Success</div>
                    <div class="stat-info">
                        <div class="stat-value">${successCount}</div>
                       
                    </div>
                </div>
                <div class="stat-card stat-failed">
                    <div class="stat-icon">Failed</div>
                    <div class="stat-info">
                        <div class="stat-value">${failedCount}</div>
                       
                    </div>
                </div>
            </div>
            
            ${successCount > 0 ? this.renderSuccessSection(successList) : ''}
            ${failedCount > 0 ? this.renderFailedSection(failedList) : ''}
        `;
        
        // Attach event listeners
        this.attachSummaryEventListeners();
        
        // Add close button handler
        const closeSummaryBtn = document.getElementById('closeSummaryBtn');
        if (closeSummaryBtn) {
            closeSummaryBtn.addEventListener('click', () => {
                this.elements.modal?.classList.remove('active');
                this.elements.modal?.classList.remove('fullscreen');
                state.reset();
                this.updateStepDisplay();
            });
        }
    },
    
    /**
     * Renders success entities section
     */
    renderSuccessSection(successList) {
        return `
            <div class="result-section success-section">
                <div class="section-header" data-section="success">
                    <div class="section-title">
                        <h3>Successfully Migrated (${successList.length})</h3>
                    </div>
                    <button class="toggle-btn">\/</button>
                </div>
                <div class="section-content" data-content="success">
                    <div class="entities-list">
                        ${successList.map(item => `
                            <div class="entity-item success-item">
                                <div class="entity-info">
                                    
                                    <div class="entity-details">
                                        <div class="entity-name">${Utils.escapeHtml(item.result.name || 'Unknown')}</div>
                                        <div class="entity-type">${Utils.escapeHtml(item.entity.type || 'N/A')}</div>
                                    </div>
                                </div>
                                <button class="btn-view" data-action="view" data-index="${item.index}">View Payload</button>
                            </div>
                        `).join('')}
                    </div>
                </div>
            </div>
        `;
    },
    
    /**
     * Renders failed entities section
     */
    renderFailedSection(failedList) {
        return `
            <div class="result-section failed-section">
                <div class="section-header" data-section="failed">
                    <div class="section-title">
                        <h3>Failed Migrations (${failedList.length})</h3>
                    </div>
                    <button class="toggle-btn">∨</button>
                </div>
                <div class="section-content" data-content="failed">
                    <div class="failed-actions">
                        <button class="btn-retry-all" id="retryAllFailed">
                                Retry All Failed (${failedList.length})
                        </button>
                    </div>
                    <div class="entities-list">
                        ${failedList.map(item => `
                            <div class="entity-item failed-item" data-failed-index="${item.index}">
                                <div class="entity-info">
                                    <div class="entity-details">
                                        <div class="entity-name">${Utils.escapeHtml(item.result.name || item.entity.display_name || 'Unknown')}</div>
                                        <div class="entity-type">${Utils.escapeHtml(item.entity.type || 'N/A')}</div>
                                        <div class="error-reason">
                                            <strong>Error:</strong> ${Utils.escapeHtml(item.result.reason || 'Unknown error')}
                                        </div>
                                    </div>
                                </div>
                                <div class="entity-actions">
                                    <button class="btn-view" data-action="view" data-index="${item.index}"> View</button>
                                    <button class="btn-edit" data-action="edit" data-index="${item.index}">Edit &amp; Retry</button>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>
            </div>
        `;
    },


    buildRetryPayload(index) {
        // Start from the last-known-good state copy
        const base = JSON.parse(JSON.stringify(state.selectedForMigration[index]));

        // If the entity row is still in the table DOM, apply any unsaved inline edits
        const row = document.querySelector(
            `#entitiesTableWrapper tbody tr[data-index="${index}"]`
        );
        if (row) {
            row.querySelectorAll('.dynamic-table-input').forEach(input => {
                const field = input.dataset.field;
                if (field) { base[field] = input.value; }
            });
            row.querySelectorAll('.row-lookup-cell').forEach(select => {
                const field = select.dataset.field;
                if (field === 'user_group_ids') {
                    base[field] = [select.value];
                } else if (field) {
                    base[field] = select.value;
                }
            });
        }

        // Strip internal tracking keys
        delete base.__originalIndex;
        delete base.__idx;
        return base;
    },

    attachSummaryEventListeners() {
        const summaryContainer = document.getElementById('migrationSummaryContainer');
        if (!summaryContainer) return;
        

        summaryContainer.querySelectorAll('.section-header').forEach(header => {
            header.addEventListener('click', (e) => {
                // Don't collapse when clicking the retry button inside the header area
                if (e.target.closest('.failed-actions') || e.target.tagName === 'BUTTON') return;

                const section = e.currentTarget.dataset.section;
                const content = summaryContainer.querySelector(`[data-content="${section}"]`);
                const toggleBtn = e.currentTarget.querySelector('.toggle-btn');
                
                if (content.style.display === 'none') {
                    content.style.display = 'block';
                    toggleBtn.textContent = "\/";
                } else {
                    content.style.display = 'none';
                    toggleBtn.textContent = '>';
                }
            });
        });
        
        
        summaryContainer.querySelectorAll('[data-action="view"]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const index = parseInt(e.currentTarget.dataset.index);
             
                const entity = state.selectedForMigration[index];
                if (entity) {
                    showEntityPayloadViewer(entity, index, false);
                }
            });
        });
        
        // Edit & Retry buttons
        summaryContainer.querySelectorAll('[data-action="edit"]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const index = parseInt(e.currentTarget.dataset.index);
                // Always read the latest entity from state — reflects any prior edits/retries
                const entity = state.selectedForMigration[index];
                if (entity) {
                    showEntityPayloadViewer(entity, index, true);
                }
            });
        });
        
        // Retry all failed button
        const retryAllBtn = document.getElementById('retryAllFailed');
        if (retryAllBtn) {
            retryAllBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.retryFailedEntities();
            });
        }
    },

    async retryFailedEntities() {
        const failedPayloads = [];
        const failedIndices  = [];
        
        state.migrationResults.forEach((result, idx) => {
            if (result.status !== 'SUCCESS') {
    
                failedPayloads.push(this.buildRetryPayload(idx));
                failedIndices.push(idx);
            }
        });
        
        if (failedPayloads.length === 0) {
            alert('No failed entities to retry');
            return;
        }
        
        const confirmed = confirm(`Retry migration for ${failedPayloads.length} failed entity(s)?`);
        if (!confirmed) return;
        
        const retryBtn = document.getElementById('retryAllFailed');
        if (!retryBtn) return;

        const originalText    = retryBtn.textContent;
        retryBtn.textContent  = `Retrying ${failedPayloads.length} entities...`;
        retryBtn.disabled     = true;
        
        try {
            Utils.log('info', `Retrying ${failedPayloads.length} failed entities`, failedPayloads);
            
            const retryResults = await ApiService.fetch('MigrateAction', failedPayloads);

            if (!retryResults || !Array.isArray(retryResults)) {
                throw new Error('Server returned an unexpected response. Please try again.');
            }
            
            // Persist updated payloads AND results back into state by their original indices
            retryResults.forEach((result, idx) => {
                const originalIndex = failedIndices[idx];
               
                state.selectedForMigration[originalIndex] = JSON.parse(JSON.stringify(failedPayloads[idx]));
                state.migrationResults[originalIndex]     = result;
            });
            
           
            this.renderMigrationSummary(state.selectedForMigration, state.migrationResults);
            
            Utils.log('info', 'Retry all completed');
            
        } catch (error) {
            Utils.log('error', 'Retry all failed:', error);
            alert('Retry failed: ' + error.message);
            retryBtn.textContent = originalText;
            retryBtn.disabled    = false;
        }
    },
    
    updateStepDisplay() {
     
        document.querySelectorAll('.step-content').forEach(step => {
            step.classList.remove('active');
        });
        
        const currentStepEl = document.getElementById(`step${state.currentStep}`);
        if (currentStepEl) {
            currentStepEl.classList.add('active');
        }
        
       
        if (state.currentStep === 4 || state.currentStep === 5) {
            this.elements.modal?.classList.add('fullscreen');
        } else {
            this.elements.modal?.classList.remove('fullscreen');
        }
        

        document.querySelectorAll('.progress-step').forEach((step, idx) => {
            step.classList.toggle('active', idx + 1 === state.currentStep);
            step.classList.toggle('completed', idx + 1 < state.currentStep);
        });
        
  
        const progressPercent = ((state.currentStep - 1) / 4) * 100;
        if (this.elements.progressFill) {
            this.elements.progressFill.style.width = `${progressPercent}%`;
        }
        

        if (this.elements.backBtn) {
            this.elements.backBtn.style.display = 
                (state.currentStep === 1 || state.currentStep === 5) ? 'none' : 'block';
        }
        

        if (this.elements.nextBtn) {
            if (state.currentStep === 5) {
                this.elements.nextBtn.style.display = 'none';
            } else {
                this.elements.nextBtn.style.display = 'block';
                if (state.currentStep === 4) {
                    this.elements.nextBtn.textContent = 'Migrate';
                } else {
                    this.elements.nextBtn.textContent = 'Next';
                }
            }
        }
        

        const titles = {
            1: 'Site24x7 Credentials',
            2: 'Select Source Vendor',
            3: `${state.selectedVendor?.toUpperCase() || 'Vendor'} Credentials`,
            4: 'Review & Migrate Entities',
            5: 'Migration Complete'
        };
        
        const subtitles = {
            1: 'Enter your Site24x7 API credentials to begin migration',
            2: 'Choose the entitying platform to migrate from',
            3: 'Enter your vendor API credentials',
            4: 'Review entities and make any necessary changes before migration',
            5: 'Your entities have been successfully migrated'
        };
        
        const modalTitle = document.getElementById('modalTitle');
        const modalSubtitle = document.getElementById('modalSubtitle');
        
        if (modalTitle) modalTitle.textContent = titles[state.currentStep] || '';
        if (modalSubtitle) modalSubtitle.textContent = subtitles[state.currentStep] || '';
    }
};

function convertFieldValue(raw, originalValue) {
    if (typeof originalValue === "number") {
        var trimmed = raw.trim();
        if (trimmed === "") return raw;
        var asNum = Number(trimmed);
        if (isNaN(asNum)) return raw;
        if (trimmed.indexOf(".") !== -1) return asNum;   // decimal → always safe
        if (Number.isSafeInteger(asNum)) return asNum;    // safe integer
        return raw;                                        // unsafe → keep string
    }
    if (typeof originalValue === "boolean") {
        if (raw === "true")  return true;
        if (raw === "false") return false;
        return raw;
    }
    if (originalValue !== null && typeof originalValue === "object") {
     
        try   { return JSON.parse(raw); }
        catch { return raw; }
    }
 
    return raw;
}



function showEntityPayloadViewer(entityData, entityIndex, allowEdit) {

    // ── Remove any existing instance so we never have two at once ──────────
    document.getElementById("payloadViewerModal")?.remove();


    var workingData = (
        state.selectedForMigration &&
        state.selectedForMigration[entityIndex] != null
    )
        ? JSON.parse(JSON.stringify(state.selectedForMigration[entityIndex]))
        : JSON.parse(JSON.stringify(entityData));


    var originalTypes = {};
    Object.keys(workingData).forEach(function(k) {
        originalTypes[k] = workingData[k];
    });


    var activeTab = "fields";   


    function collectCurrentTabData() {
        var result = JSON.parse(JSON.stringify(workingData));

        if (activeTab === "fields") {
            content.querySelectorAll("[data-field]").forEach(function(el) {
                var fieldName = el.dataset.field;
                var raw       = el.value;
                
                var ref = originalTypes.hasOwnProperty(fieldName)
                              ? originalTypes[fieldName]
                              : workingData[fieldName];
                result[fieldName] = convertFieldValue(raw, ref);
            });

        } else if (activeTab === "json" || activeTab === "payload") {
            var ta = content.querySelector("textarea.pv-code-editor");
            if (ta) {
                try {
                    var parsed = JSON.parse(ta.value);
                    
               
                    result = Object.assign({}, result, parsed);
                } catch (e) {
                
                    alert("Warning: JSON is invalid — saving the last valid state.");
                }
            }
        }


        delete result.__originalIndex;
        delete result.__idx;
        return result;
    }


    function syncTabToWorkingData() {
        if (!allowEdit) { return; }
        var collected = collectCurrentTabData();
      
        if (workingData.__originalIndex !== undefined) { collected.__originalIndex = workingData.__originalIndex; }
        if (workingData.__idx           !== undefined) { collected.__idx           = workingData.__idx;           }
        workingData = collected;
    }

  
    var modal = document.createElement("div");
    modal.id        = "payloadViewerModal";
    modal.className = "pv-overlay";

    var card = document.createElement("div");
    card.className = "pv-card";

    // Header
    var header = document.createElement("div");
    header.className = "pv-header";

    var titleWrap = document.createElement("div");

    var title = document.createElement("h2");
    title.className   = "pv-title";
    title.textContent = workingData.display_name || "Entity Payload";

    var subtitle = document.createElement("p");
    subtitle.className   = "pv-subtitle";
    subtitle.textContent = allowEdit
        ? 'Edit the fields below, then click "Save & Retry Migration"'
        : "Read-only view of the migration payload";

    titleWrap.appendChild(title);
    titleWrap.appendChild(subtitle);

    var closeBtn = document.createElement("button");
    closeBtn.className   = "pv-close-btn";
    closeBtn.textContent = "\u2715";

    header.appendChild(titleWrap);
    header.appendChild(closeBtn);

    // Tab bar
    var tabBar = document.createElement("div");
    tabBar.className = "pv-tabs";

    var TABS = [
        { id: "fields",  label: allowEdit ? " Edit Fields" : "View Fields" },
        { id: "json",    label: "{ } Raw JSON"                                    },
        { id: "payload", label: "Migration Payload"                        }
    ];

    function activateTabBtn(id) {
        tabBar.querySelectorAll(".pv-tab-btn").forEach(function(btn) {
            btn.classList.toggle("pv-tab-btn--active", btn.dataset.tab === id);
        });
    }

    TABS.forEach(function(tabDef) {
        var btn = document.createElement("button");
        btn.className   = "pv-tab-btn" + (tabDef.id === activeTab ? " pv-tab-btn--active" : "");
        btn.dataset.tab = tabDef.id;
        btn.textContent = tabDef.label;

        btn.addEventListener("click", function() {
            if (tabDef.id === activeTab) { return; }   

            syncTabToWorkingData();      
            activeTab = tabDef.id;
            activateTabBtn(activeTab);
            renderTabContent();              
        });

        tabBar.appendChild(btn);
    });

    // Content area (tab body)
    var content = document.createElement("div");
    content.className = "pv-content";

    // Footer
    var footer = document.createElement("div");
    footer.className = "pv-footer";

    var btnClose = document.createElement("button");
    btnClose.className   = "pv-btn-close";
    btnClose.textContent = "Close";
    footer.appendChild(btnClose);

    if (allowEdit) {
        var btnSave = document.createElement("button");
        btnSave.className   = "pv-btn-save";
        btnSave.textContent = " Save Changes";

        btnSave.addEventListener("click", function() {
          
            var saved = collectCurrentTabData();

            if (!saved || Object.keys(saved).length === 0) {
                alert("Nothing to save. Please fill in the required fields.");
                return;
            }

            Utils.log("info", "[Payload Viewer] Saving entity at index " + entityIndex, saved);

            // Persist into state so future opens & retries see the edited data
            state.selectedForMigration[entityIndex] = JSON.parse(JSON.stringify(saved));

            // Keep workingData in sync
            workingData = JSON.parse(JSON.stringify(saved));

            // Refresh summary so entity name / details reflect edits
            UIController.renderMigrationSummary(
                state.selectedForMigration,
                state.migrationResults
            );

            modal.remove();
        });

        var btnRetry = document.createElement("button");
        btnRetry.className   = "pv-btn-retry";
        btnRetry.textContent = " Save & Retry Migration";

        btnRetry.addEventListener("click", function() {
            retrySingle(btnRetry);
        });

        footer.appendChild(btnSave);
        footer.appendChild(btnRetry);
    }

    card.appendChild(header);
    card.appendChild(tabBar);
    card.appendChild(content);
    card.appendChild(footer);
    modal.appendChild(card);



    function renderTabContent() {
        content.innerHTML = "";
        if      (activeTab === "fields")  { renderFields();  }
        else if (activeTab === "json")    { renderJson();    }
        else if (activeTab === "payload") { renderPayload(); }
    }

    // Fields tab
    function renderFields() {
        var grid = document.createElement("div");
        grid.className = "pv-fields-grid";

        var INTERNAL = ["__originalIndex", "__idx"];

        Object.keys(workingData)
            .filter(function(f) { return !INTERNAL.includes(f); })
            .forEach(function(field) {
                var row = document.createElement("div");
                row.className = "pv-field-row";

                var lbl = document.createElement("label");
                lbl.className   = "pv-field-label";
                lbl.textContent = field
                    .replace(/_/g, " ")
                    .replace(/\b\w/g, function(c) { return c.toUpperCase(); });

                var valWrap = document.createElement("div");
                valWrap.className = "pv-field-value";

                if (allowEdit) {
                    var v     = workingData[field];
                    var isObj = (v !== null && typeof v === "object");

                    if (isObj) {
                        // Textarea for objects / arrays
                        var ta = document.createElement("textarea");
                        ta.className      = "pv-textarea pv-textarea--json";
                        ta.dataset.field  = field;
                        ta.value          = JSON.stringify(v, null, 2);
                        valWrap.appendChild(ta);
                    } else {
                        // Single-line textarea for all other fields
                        var ta = document.createElement("textarea");
                        ta.className     = "pv-textarea";
                        ta.dataset.field = field;
                        ta.rows          = 1;
                        ta.value         = String(v != null ? v : "");
                        valWrap.appendChild(ta);
                    }

                } else {
                    var ro = document.createElement("div");
                    ro.className   = "pv-field-readonly";
                    var rv = workingData[field];
                    ro.textContent = (rv !== null && typeof rv === "object")
                        ? JSON.stringify(rv, null, 2)
                        : String(rv != null ? rv : "");
                    valWrap.appendChild(ro);
                }

                row.appendChild(lbl);
                row.appendChild(valWrap);
                grid.appendChild(row);
            });

        content.appendChild(grid);
    }

    // Raw JSON tab ────────────────────────────────────────────────────────────
    function renderJson() {
        var ta = document.createElement("textarea");
        ta.className = "pv-code-editor";
        ta.value     = JSON.stringify(workingData, null, 2);
        ta.readOnly  = !allowEdit;

        if (allowEdit) {
            ta.addEventListener("input", function() {
                try {
                    JSON.parse(ta.value);
                    ta.classList.remove("pv-code-editor--error");
                } catch (e) {
                    ta.classList.add("pv-code-editor--error");
                }
            });
        }

        content.appendChild(ta);
    }

    // Migration Payload tab ───────────────────────────────────────────────────
    function renderPayload() {
        // Show a clean copy (internal tracking keys removed)
        var display = JSON.parse(JSON.stringify(workingData));
        delete display.__originalIndex;
        delete display.__idx;

        var ta = document.createElement("textarea");
        ta.className = "pv-code-editor";
        ta.value     = JSON.stringify(display, null, 2);
        ta.readOnly  = !allowEdit;

        if (allowEdit) {
            ta.addEventListener("input", function() {
                try {
                    JSON.parse(ta.value);
                    ta.classList.remove("pv-code-editor--error");
                } catch (e) {
                    ta.classList.add("pv-code-editor--error");
                }
            });
        }

        content.appendChild(ta);
    }

    // ── retrySingle ───────────────────────────────────────────────────────────
    async function retrySingle(btn) {
        // Read the live DOM right now
        var payload = collectCurrentTabData();

        Utils.log("info", "[Payload Viewer] Retry payload for index " + entityIndex + ":", payload);

        if (!payload || Object.keys(payload).length === 0) {
            alert("Cannot retry: payload is empty. Please fill in the required fields.");
            return;
        }

        var origText    = btn.textContent;
        btn.textContent = "Retrying\u2026";
        btn.disabled    = true;

        try {
            // Persist edited entity into state BEFORE the API call
            state.selectedForMigration[entityIndex] = JSON.parse(JSON.stringify(payload));
            workingData = JSON.parse(JSON.stringify(payload));

            // Call the server with ONLY this entity
            var results = await ApiService.fetch("MigrateAction", [payload]);

            if (!results || !Array.isArray(results) || results.length === 0) {
                throw new Error("Server returned an unexpected response. Please try again.");
            }

            var result = results[0];
            Utils.log("info", "[Payload Viewer] Retry result:", result);

            // Persist new migration result into state
            state.migrationResults[entityIndex] = result;

            // Re-render the summary (entity may now show as SUCCESS)
            UIController.renderMigrationSummary(
                state.selectedForMigration,
                state.migrationResults
            );

            // Close the modal
            modal.remove();

        } catch (err) {
            Utils.log("error", "[Payload Viewer] Retry failed:", err);
            alert("Retry failed: " + err.message);
            btn.textContent = origText;
            btn.disabled    = false;
        }
    }

    // ── Close actions ─────────────────────────────────────────────────────────
    closeBtn.addEventListener("click", function() { modal.remove(); });
    btnClose.addEventListener("click", function() { modal.remove(); });
    modal.addEventListener("click", function(e) {
        if (e.target === modal) { modal.remove(); }
    });

    // ── Initial render ────────────────────────────────────────────────────────
    renderTabContent();
    document.body.appendChild(modal);
}



function showEntityDetailsEditor(entityData, entityIndex) {
    document.getElementById("entityEditorModal")?.remove();

    // Always open with the freshest data from state (respects prior edits).
    var editedData = (
        state.fetchedData &&
        state.fetchedData.entities &&
        state.fetchedData.entities[entityIndex] != null
    )
        ? JSON.parse(JSON.stringify(state.fetchedData.entities[entityIndex]))
        : JSON.parse(JSON.stringify(entityData));


    var originalTypes = {};
    Object.keys(editedData).forEach(function(k) {
        originalTypes[k] = editedData[k];
    });

    var activeTab = "editFields";

    var modal = document.createElement("div");
    modal.id        = "entityEditorModal";
    modal.className = "ee-overlay";

    var card = document.createElement("div");
    card.className = "ee-card";

    // Header
    var header = document.createElement("div");
    header.className = "ee-header";

    var title = document.createElement("h2");
    title.className   = "ee-title";
    title.textContent = editedData.display_name || "Entity Details";

    var closeBtn = document.createElement("button");
    closeBtn.className   = "ee-close-btn";
    closeBtn.textContent = "\u2715";

    header.appendChild(title);
    header.appendChild(closeBtn);

    // Tab bar
    var tabBar = document.createElement("div");
    tabBar.className = "ee-tabs";

    var TABS = [
        { id: "editFields",       label: "Edit Fields"  },
        { id: "rawJson",          label: "{ } Raw JSON"         },
        { id: "migrationPayload", label: "Migration Payload"    }
    ];

    function activateTab(id) {
        tabBar.querySelectorAll(".ee-tab-btn").forEach(function(btn) {
            btn.classList.toggle("ee-tab-btn--active", btn.dataset.tab === id);
        });
    }


    function collectEditorTabData() {
        if (activeTab === "editFields") {
            content.querySelectorAll("[data-field]").forEach(function(inp) {
                var f   = inp.dataset.field;
                var raw = inp.value;
                var ref = originalTypes.hasOwnProperty(f)
                              ? originalTypes[f]
                              : editedData[f];
                editedData[f] = convertFieldValue(raw, ref);
            });
        } else if (activeTab === "rawJson" || activeTab === "migrationPayload") {
            var ta = content.querySelector("textarea.ee-code-editor");
            if (ta) {
                try {
                    var parsed = JSON.parse(ta.value);
                    editedData = Object.assign(
                        {},
                        editedData,
                        parsed,
                        {
                            __originalIndex: editedData.__originalIndex,
                            __idx:           editedData.__idx
                        }
                    );
                } catch (e) {
                   console.warn("Invalid JSON in editor — keeping last valid state.");
                }
            }
        }
    }

    TABS.forEach(function(tab) {
        var btn = document.createElement("button");
        btn.className   = "ee-tab-btn" + (tab.id === activeTab ? " ee-tab-btn--active" : "");
        btn.dataset.tab = tab.id;
        btn.textContent = tab.label;
        btn.addEventListener("click", function() {
            if (tab.id === activeTab) { return; }
            collectEditorTabData();   // flush current tab into editedData
            activeTab = tab.id;
            activateTab(activeTab);
            renderTabContent();       // re-render from latest editedData
        });
        tabBar.appendChild(btn);
    });

    // Content & footer
    var content = document.createElement("div");
    content.className = "ee-content";

    var footer = document.createElement("div");
    footer.className = "ee-footer";

    var btnClose = document.createElement("button");
    btnClose.className   = "ee-btn-close";
    btnClose.textContent = "Close";

    var btnSave = document.createElement("button");
    btnSave.className   = "ee-btn-save";
    btnSave.textContent = " Save Changes";

    footer.appendChild(btnClose);
    footer.appendChild(btnSave);

    card.appendChild(header);
    card.appendChild(tabBar);
    card.appendChild(content);
    card.appendChild(footer);
    modal.appendChild(card);

    // Tab renderers
    function renderTabContent() {
        content.innerHTML = "";
        if      (activeTab === "editFields")       renderEditFields();
        else if (activeTab === "rawJson")          renderRawJson();
        else if (activeTab === "migrationPayload") renderMigrationPayload();
    }

    function renderEditFields() {
        var grid = document.createElement("div");
        grid.className = "ee-fields-grid";

        var INTERNAL = ["__originalIndex", "__idx"];

        Object.keys(editedData)
            .filter(function(f) { return !INTERNAL.includes(f); })
            .forEach(function(field) {
                var row = document.createElement("div");
                row.className = "ee-field-row";

                var lbl = document.createElement("label");
                lbl.className   = "ee-field-label";
                lbl.textContent = field
                    .replace(/_/g, " ")
                    .replace(/\b\w/g, function(c) { return c.toUpperCase(); });

                var v     = editedData[field];
                var isObj = (v !== null && typeof v === "object");

                var inputEl       = document.createElement("input");
                inputEl.type      = "text";
                inputEl.className = "ee-field-input";
                inputEl.dataset.field = field;
                inputEl.value     = isObj
                    ? JSON.stringify(v)
                    : String(v != null ? v : "");

                row.appendChild(lbl);
                row.appendChild(inputEl);
                grid.appendChild(row);
            });

        content.appendChild(grid);
    }

    function renderRawJson() {
        var ta = document.createElement("textarea");
        ta.className = "ee-code-editor";
        ta.value     = JSON.stringify(editedData, null, 2);
        ta.addEventListener("input", function() {
            try {
                JSON.parse(ta.value);
                ta.classList.remove("ee-code-editor--error");
            } catch (e) {
                ta.classList.add("ee-code-editor--error");
            }
        });
        content.appendChild(ta);
    }

    function renderMigrationPayload() {
        var pl = JSON.parse(JSON.stringify(editedData));
        delete pl.__originalIndex;
        delete pl.__idx;
        var ta = document.createElement("textarea");
        ta.className = "ee-code-editor";
        ta.value     = JSON.stringify(pl, null, 2);
        ta.addEventListener("input", function() {
            try {
                JSON.parse(ta.value);
                ta.classList.remove("ee-code-editor--error");
            } catch (e) {
                ta.classList.add("ee-code-editor--error");
            }
        });
        content.appendChild(ta);
    }

    // saveChanges — flush DOM -> editedData -> state + table row + close
    function saveChanges() {
        collectEditorTabData();

        var toSave = JSON.parse(JSON.stringify(editedData));

        // Persist into state.fetchedData so getSelectedEntities() picks up the edit
        if (state.fetchedData && state.fetchedData.entities) {
            state.fetchedData.entities[entityIndex] = toSave;
        }

        // Reflect edits immediately in the table row inputs
        var row = document.querySelector(
            "#entitiesTableWrapper tbody tr[data-index='" + entityIndex + "']"
        );
        if (row) {
            row.querySelectorAll(".dynamic-table-input").forEach(function(inp) {
                var f = inp.dataset.field;
                if (f && toSave[f] !== undefined) {
                    inp.value = (toSave[f] !== null && typeof toSave[f] === "object")
                        ? JSON.stringify(toSave[f])
                        : String(toSave[f]);
                }
            });
        }

        Utils.log("info", "[Entity Editor] Saved entity at index " + entityIndex, toSave);
        modal.remove();
    }

    closeBtn.addEventListener("click",  function() { modal.remove(); });
    btnClose.addEventListener("click",  function() { modal.remove(); });
    btnSave.addEventListener("click",   saveChanges);
    modal.addEventListener("click", function(e) { if (e.target === modal) { modal.remove(); } });

    renderTabContent();
    document.body.appendChild(modal);
}


// ============================================================================
// INITIALIZATION
// ============================================================================
document.addEventListener("DOMContentLoaded", function() { UIController.init(); });

// ============================================================================
// DEBUG
// ============================================================================
window.AstraDebug = {
    state:       state,
    config:      AstraConfig,
    getSelected: function() { return MigrationController.getSelectedEntities(); },
    getLookup:   function() { return state.lookupData; }
};
