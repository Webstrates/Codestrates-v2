let BASE_PATH = "autoDOMCache.";
let META_PATH = BASE_PATH+"meta.";
let DATA_PATH = BASE_PATH+"data.";
let KNOWN_EMPTIES = ["text/x-scss"];

async function digest(msg) {
    //Get raw bytes
    let hashBytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(msg));

    //Create uint8 array
    let hashArray = new Uint8Array(hashBytes);

    //Convert to hex
    return Array.prototype.map.call(hashArray, (x)=>{
        return ("0"+x.toString(16)).slice(-2);
    }).join("");
}

class AutoDOMCache {
    static get supportsVariants() {
        return true;
    }

    static async path(type, source, variant) {
        const hash = await digest(source);
        const key = type + "." + hash + "." + source.length;
        return variant == null ? key : key + ".variant." + encodeURIComponent(variant);
    }

    static async get(fragment, options = {}) {
        try {
            return await this.read(fragment, options);
        } catch {
            return null;
        }
    }

    static async read(fragment, options) {
        if (AutoDOMCache.DEBUG) console.log("Requesting cache for", fragment);
        let type = fragment.type;
        const currentContent = options.source ?? fragment.raw;
        
        // Hardcode special case known types supporting empty
        if (KNOWN_EMPTIES.includes(type)){
            if (currentContent.trim().length===0){
                if (AutoDOMCache.DEBUG) console.log("Returning known empty for ", fragment);
                return "";
            }
        }
        
        // Otherwise look it up in the cache
        const fragmentPath = await this.path(type, currentContent, options.variant);
        if (AutoDOMCache.DEBUG) console.log("Cache path is ", fragmentPath);
        const meta = localStorage.getItem(META_PATH + fragmentPath);
        if (!meta) return null;
        const entry = JSON.parse(meta);
        if (entry.compressed) return null;
        entry.hits++;
        entry.lastHit = Date.now();
        localStorage.setItem(META_PATH + fragmentPath, JSON.stringify(entry));
        return localStorage.getItem(DATA_PATH + fragmentPath);
    }
    
    static async set(fragment, renderedContent, options = {}) {
        try {
            await this.write(fragment, renderedContent, options);
        } catch {
            // Quota, storage access and hashing failures must not block rendering.
        }
    }

    static async write(fragment, renderedContent, options) {
        if (AutoDOMCache.DEBUG) console.log("Storing cache entry for", fragment);
        
        let type = fragment.type;
        const currentContent = options.source ?? fragment.raw;
        
        // Don't cache known types that support empty->empty
        if (KNOWN_EMPTIES.includes(type)){
            if (currentContent.trim().length===0){
                return;
            }
        }
        
        // Otherwise store it in the cache
        const fragmentPath = await this.path(type, currentContent, options.variant);
               
        localStorage.setItem(DATA_PATH+fragmentPath, renderedContent);
        localStorage.setItem(META_PATH+fragmentPath, JSON.stringify({
            hits: 0,
            lastHit: 0,
            created: Date.now(),
            compressed: false
        }));
    }
    
    static purge(){
        let now = Date.now();
        let entriesToKill = [];
        let entriesToSort = new Map();
        for (let i = 0; i < localStorage.length; i++){
            let key = localStorage.key(i);
            let metaJSON = localStorage.getItem(key);
            
            if (key.startsWith(META_PATH)){
                let dataKey = DATA_PATH + (key.substring(META_PATH.length));
                let entryMeta;
                try {
                    entryMeta = JSON.parse(metaJSON);
                } catch (ex){
                    // Ignore
                }

                if ((!entryMeta) || (entryMeta.lastHit && entryMeta.lastHit < now - AutoDOMCache.parameters.maxAge)){ 
                    // Invalid or too old, kill meta+data
                    entriesToKill.push(key);
                    entriesToKill.push(dataKey);
                    continue;
                } else {
                    // Good one, store the size info
                    try {
                        entryMeta.contentLength = metaJSON.length + localStorage.getItem(dataKey).length;
                        entriesToSort.set(key, entryMeta);                
                    } catch (ex){
                        entriesToKill.push(key); // Orphaned node? kill key                        
                    }
                }
            }
        }
        
        // Purge stale entries
        console.log("AutoDOMCache: Purging "+entriesToKill.length+" stale items...");
        entriesToKill.forEach((entry)=>{            
            localStorage.removeItem(entry);
        });
        
        // TODO: Also purge longest and/or oldest entries down to maxEntries size
        let tooManyEntries = AutoDOMCache.parameters.maxEntries - entriesToSort.length;
        
        // TODO: Finally purge big entries down to maxSize size
        
        // Update purge timestamp
        AutoDOMCache.parameters.lastPurge = Date.now();        
        localStorage.setItem(PARAM_PATH, JSON.stringify(AutoDOMCache.parameters));
    }
}

// Init cache params
let PARAM_PATH = BASE_PATH+"params";
let defaultParams = {
    maxEntries: 1000,
    maxAge: 3600*24*30,
    maxSize: 1024*512,
    lastPurge: 1,
    purgeFrequency: 3600*24*2
};
try {
    const paramString = localStorage.getItem(PARAM_PATH);
    AutoDOMCache.parameters = JSON.parse(paramString);
    if (!(AutoDOMCache.parameters.maxEntries && AutoDOMCache.parameters.maxAge && AutoDOMCache.parameters.maxSize && AutoDOMCache.parameters.lastPurge && AutoDOMCache.parameters.purgeFrequency)) throw new Error("AutoDOMCache could not parse initialization params from localStorage, restoring defaults");
} catch (ex) {
    AutoDOMCache.parameters = defaultParams;
    try {
        localStorage.setItem(PARAM_PATH, JSON.stringify(defaultParams));
    } catch {
        // Keep the defaults in memory when storage is disabled.
    }
}

// Schedule cleanups occasionally
if (Date.now()-AutoDOMCache.parameters.lastPurge > AutoDOMCache.parameters.purgeFrequency){
    setTimeout(() => {
        try {
            AutoDOMCache.purge();
        } catch {
            // Storage can become unavailable between scheduling and cleanup.
        }
    }, 3000);
}

AutoDOMCache.DEBUG=false;
window.AutoDOMCache = AutoDOMCache;
