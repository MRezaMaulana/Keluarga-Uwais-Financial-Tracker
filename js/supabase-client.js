// Supabase Client Initialization

// Use _supabaseClient to avoid conflict with global CDN variable
let _supabaseClient = null;

function initSupabase() {
    if (_supabaseClient) return _supabaseClient;
    
    const config = typeof SUPABASE_CONFIG !== 'undefined' ? SUPABASE_CONFIG : {
        url: 'YOUR_SUPABASE_PROJECT_URL',
        anonKey: 'YOUR_SUPABASE_ANON_KEY'
    };
    
    if (config.url === 'YOUR_SUPABASE_PROJECT_URL' || config.anonKey === 'YOUR_SUPABASE_ANON_KEY') {
        console.warn('Supabase credentials not configured. Using localStorage fallback.');
        return null;
    }
    
    try {
        _supabaseClient = window.supabase.createClient(config.url, config.anonKey);
        console.log('Supabase client initialized');
        return _supabaseClient;
    } catch (error) {
        console.error('Failed to initialize Supabase:', error);
        return null;
    }
}

function getSupabase() {
    if (!_supabaseClient) {
        return initSupabase();
    }
    return _supabaseClient;
}

function isSupabaseConfigured() {
    const config = typeof SUPABASE_CONFIG !== 'undefined' ? SUPABASE_CONFIG : null;
    return config && config.enabled === true && config.url !== 'YOUR_SUPABASE_PROJECT_URL' && config.anonKey !== 'YOUR_SUPABASE_ANON_KEY';
}

// Export to window for global access
window.isSupabaseConfigured = isSupabaseConfigured;
