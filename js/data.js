// Data Models and Storage

// Global caches for realtime data
let _transaksiCache = null;
let _dompetSaldoCache = null;
let _budgetCache = null;
let _tabunganCache = null;
let _kategoriCache = null;
let _realtimeChannels = [];

const DOMPET = ['BCA', 'BSI', 'DANA', 'JAGO', 'CASH'];

// Helper function to get local date string (YYYY-MM-DD) in local timezone
function getLocalDateString(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

// Default kategori sebagai fallback
const DEFAULT_KATEGORI_MASUK = [
    'Gaji', 'Balancing', 'Bonus', 'THR', 'Sakinah',
    'Freelance', 'Satu Semesta Fareza', 'Fee Mas Dayat', 'Pindah Dompet', 'Lainnya'
];

const DEFAULT_KATEGORI_KELUAR = [
    'Jajan', 'Dapur', 'Kebersihan', 'Belanja',
    'Tagihan', 'Parkir', 'Transportasi',
    'Pacaran', 'Sampah', 'Ronda', 'Zakat Fitrah', 'Mudik', 'Pindah Dompet'
];

const USERS = {
    suami: {
        id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
        name: 'Bapak',
        username: 'suami',
        password: 'suami123',
        role: 'admin',
        canViewAll: true,
        canEditAll: true
    },
    istri: {
        id: 'b2c3d4e5-f6a7-8901-bcde-f12345678901',
        name: 'Ibu',
        username: 'istri',
        password: 'istri123',
        role: 'istri',
        canViewAll: true,
        canEditAll: false,
        readOnly: false
    },
    anak: {
        id: 'c3d4e5f6-a7b8-9012-cdef-123456789012',
        name: 'Uwais',
        username: 'anak',
        password: 'anak123',
        role: 'anak',
        canViewAll: true,
        canEditAll: false,
        readOnly: false
    }
};

// Export to window for global access
window.DOMPET = DOMPET;
window.DEFAULT_KATEGORI_MASUK = DEFAULT_KATEGORI_MASUK;
window.DEFAULT_KATEGORI_KELUAR = DEFAULT_KATEGORI_KELUAR;
window.USERS = USERS;
window.getKategori = getKategori;
window.addKategori = addKategori;
window.deleteKategori = deleteKategori;
window.withdrawTabungan = withdrawTabungan;
window.getTabungan = getTabungan;

// Cache invalidation helper
window.invalidateCaches = function(types = 'all') {
    if (types === 'all' || types === 'transaksi') _transaksiCache = null;
    if (types === 'all' || types === 'dompet') _dompetSaldoCache = null;
    if (types === 'all' || types === 'budget') _budgetCache = null;
    if (types === 'all' || types === 'tabungan') _tabunganCache = null;
    if (types === 'all' || types === 'kategori') _kategoriCache = null;
};

// Kategori Master Data
async function getKategori() {
    if (_kategoriCache !== null && _kategoriCache.length > 0) return _kategoriCache;

    if (useSupabase()) {
        try {
            const supabase = getSupabase();
            const { data, error } = await supabase.from('kategori').select('*').order('nama', { ascending: true });
            if (error) {
                console.error('Error fetching kategori from Supabase:', error);
            } else if (data && data.length > 0) {
                _kategoriCache = data;
                return _kategoriCache;
            }
        } catch (err) {
            console.error('Exception fetching kategori from Supabase:', err);
        }
    }

    // localStorage fallback
    let kategori = JSON.parse(localStorage.getItem('ryufm_kategori') || '[]');
    if (!Array.isArray(kategori)) kategori = [];
    if (kategori.length === 0) {
        // Seed default
        const defaults = [
            ...DEFAULT_KATEGORI_MASUK.map(n => ({ nama: n, tipe: 'masuk' })),
            ...DEFAULT_KATEGORI_KELUAR.map(n => ({ nama: n, tipe: 'keluar' }))
        ];
        localStorage.setItem('ryufm_kategori', JSON.stringify(defaults));
        kategori = defaults;
    }
    _kategoriCache = kategori;
    return _kategoriCache;
}

async function addKategori(nama, tipe) {
    if (useSupabase()) {
        try {
            const supabase = getSupabase();
            const { data, error } = await supabase.from('kategori').insert({ nama, tipe }).select().single();
            if (error) {
                console.error('Error adding kategori:', error);
                if (error.code === '23505') {
                    throw new Error('Kategori dengan nama tersebut sudah ada');
                }
                throw error;
            }
            if (_kategoriCache) _kategoriCache.push(data);
            return data;
        } catch (err) {
            console.warn('Supabase insert kategori failed, falling back to localStorage:', err);
        }
    }

    // localStorage fallback
    const data = JSON.parse(localStorage.getItem('ryufm_kategori') || '[]');
    if (data.find(k => k.nama === nama)) {
        throw new Error('Kategori dengan nama tersebut sudah ada');
    }
    const newKategori = { id: Date.now().toString(), nama, tipe };
    data.push(newKategori);
    localStorage.setItem('ryufm_kategori', JSON.stringify(data));
    if (_kategoriCache) _kategoriCache.push(newKategori);
    return newKategori;
}

async function deleteKategori(id) {
    if (useSupabase()) {
        try {
            const supabase = getSupabase();
            const { error } = await supabase.from('kategori').delete().eq('id', id);
            if (error) {
                console.error('Error deleting kategori:', error);
                throw error;
            }
            if (_kategoriCache) _kategoriCache = _kategoriCache.filter(k => k.id !== id);
            return true;
        } catch (err) {
            console.warn('Supabase delete kategori failed, falling back to localStorage:', err);
        }
    }

    // localStorage fallback
    const data = JSON.parse(localStorage.getItem('ryufm_kategori') || '[]');
    const filtered = data.filter(k => k.id !== id);
    localStorage.setItem('ryufm_kategori', JSON.stringify(filtered));
    if (_kategoriCache) _kategoriCache = _kategoriCache.filter(k => k.id !== id);
    return true;
}

// Check if using Supabase or localStorage
// Supabase hanya digunakan jika configured DAN user sudah login via Supabase Auth
function useSupabase() {
    const configured = typeof isSupabaseConfigured === 'function' && isSupabaseConfigured();
    return configured;
}

// Initialize data from localStorage or use defaults (fallback)
function initializeData() {
    if (useSupabase()) {
        console.log('Using Supabase for data storage');
        return;
    }
    
    if (!localStorage.getItem('ryufm_initialized')) {
        const initialData = {
            transaksi: [],
            budget: [],
            tabungan: [],
            dompetSaldo: {
                'BCA': 0,
                'BSI': 0,
                'DANA': 0,
                'JAGO': 0,
                'CASH': 0
            }
        };
        localStorage.setItem('ryufm_transaksi', JSON.stringify(initialData.transaksi));
        localStorage.setItem('ryufm_budget', JSON.stringify(initialData.budget));
        localStorage.setItem('ryufm_tabungan', JSON.stringify(initialData.tabungan));
        localStorage.setItem('ryufm_dompet_saldo', JSON.stringify(initialData.dompetSaldo));
        localStorage.setItem('ryufm_initialized', 'true');
    }
}

// ============================================
// Realtime Subscriptions
// ============================================
async function initRealtimeSubscriptions(userId) {
    if (!useSupabase()) return;
    const supabase = getSupabase();
    if (!supabase) return;

    // Clean up existing channels
    _realtimeChannels.forEach(ch => supabase.removeChannel(ch));
    _realtimeChannels = [];

    const user = Object.values(USERS).find(u => u.id === userId);
    const anakId = Object.values(USERS).find(u => u.role === 'anak')?.id;

    // All users can view all data, so all records are relevant
    function isRelevantTransaksi(record) {
        return !!record;
    }
    function isRelevantBudget(record) {
        return !!record;
    }
    function isRelevantTabungan(record) {
        return !!record;
    }

    // 1. Transaksi realtime
    const transaksiChannel = supabase
        .channel('transaksi-changes')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'transaksi' }, (payload) => {
            // Invalidate dompet saldo cache because saldo is calculated from transaksi
            _dompetSaldoCache = null;
            if (!_transaksiCache) return;
            if (payload.eventType === 'INSERT') {
                if (isRelevantTransaksi(payload.new)) {
                    _transaksiCache.unshift(payload.new);
                }
            } else if (payload.eventType === 'UPDATE') {
                const idx = _transaksiCache.findIndex(t => t.id === payload.new.id);
                if (idx !== -1) {
                    _transaksiCache[idx] = payload.new;
                } else if (isRelevantTransaksi(payload.new)) {
                    _transaksiCache.unshift(payload.new);
                }
            } else if (payload.eventType === 'DELETE') {
                _transaksiCache = _transaksiCache.filter(t => t.id !== payload.old.id);
            }
            // Re-render current active screen if it's transaksi-related
            if (typeof loadTransaksiScreen === 'function') loadTransaksiScreen();
            if (typeof loadHomeScreen === 'function') loadHomeScreen();
        })
        .subscribe();
    _realtimeChannels.push(transaksiChannel);

    // 2. Dompet Saldo realtime
    const dompetChannel = supabase
        .channel('dompet_saldo-changes')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'dompet_saldo' }, (payload) => {
            if (!_dompetSaldoCache) return;
            if (payload.new && payload.new.dompet) {
                _dompetSaldoCache[payload.new.dompet] = parseFloat(payload.new.saldo);
            }
            if (typeof loadHomeScreen === 'function') loadHomeScreen();
        })
        .subscribe();
    _realtimeChannels.push(dompetChannel);

    // 3. Budget realtime
    const budgetChannel = supabase
        .channel('budget-changes')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'budget' }, (payload) => {
            _budgetCache = null; // invalidate cache on any change
            if (typeof loadPlanningScreen === 'function') loadPlanningScreen();
        })
        .subscribe();
    _realtimeChannels.push(budgetChannel);

    // 4. Tabungan realtime
    const tabunganChannel = supabase
        .channel('tabungan-changes')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'tabungan' }, (payload) => {
            if (!_tabunganCache) return;
            if (payload.eventType === 'INSERT') {
                if (isRelevantTabungan(payload.new)) {
                    _tabunganCache.push(payload.new);
                }
            } else if (payload.eventType === 'UPDATE') {
                const idx = _tabunganCache.findIndex(t => t.id === payload.new.id);
                if (idx !== -1) {
                    _tabunganCache[idx] = payload.new;
                } else if (isRelevantTabungan(payload.new)) {
                    _tabunganCache.push(payload.new);
                }
            } else if (payload.eventType === 'DELETE') {
                _tabunganCache = _tabunganCache.filter(t => t.id !== payload.old.id);
            }
            if (typeof loadTabunganScreen === 'function') loadTabunganScreen();
        })
        .subscribe();
    _realtimeChannels.push(tabunganChannel);

    console.log('[Realtime] Subscriptions initialized');
}

// Transaction CRUD
async function getTransaksi(userId) {
    if (_transaksiCache) return _transaksiCache;

    if (useSupabase()) {
        const supabase = getSupabase();
        const { data, error } = await supabase.from('transaksi').select('*').order('created_at', { ascending: false });
        if (error) {
            console.error('Error fetching transaksi from Supabase:', error);
        } else {
            _transaksiCache = data || [];
            return _transaksiCache;
        }
    }

    // localStorage fallback
    const transaksi = JSON.parse(localStorage.getItem('ryufm_transaksi') || '[]');
    _transaksiCache = transaksi;
    return _transaksiCache;
}

async function addTransaksi(transaksi) {
    console.log('[addTransaksi] useSupabase:', useSupabase());
    if (useSupabase()) {
        const supabase = getSupabase();
        console.log('[addTransaksi] Inserting to Supabase:', transaksi);
        const { data, error } = await supabase.from('transaksi').insert({
            user_id: transaksi.user,
            tipe: transaksi.tipe,
            nominal: transaksi.nominal,
            dompet: transaksi.dompet,
            kategori: transaksi.kategori,
            tanggal: transaksi.tanggal,
            catatan: transaksi.catatan,
            biaya_parkir: transaksi.biaya_parkir || 0,
            biaya_admin: transaksi.biaya_admin || 0
        }).select().single();

        console.log('[addTransaksi] Supabase result:', { data, error });

        if (error) {
            console.error('Error adding transaksi to Supabase:', error);
            console.warn('Falling back to localStorage');
        } else {
            // Optimistically update cache
            if (_transaksiCache) _transaksiCache.unshift(data);
            // Update dompet saldo
            await updateDompetSaldo(transaksi.dompet, transaksi.nominal, transaksi.tipe);
            // Invalidate so next loadHomeScreen recalculates from DB for accuracy
            _dompetSaldoCache = null;
            return data;
        }
    }

    // localStorage fallback
    console.log('[addTransaksi] Using localStorage fallback');
    const data = JSON.parse(localStorage.getItem('ryufm_transaksi') || '[]');
    const newTransaksi = {
        id: Date.now().toString(),
        ...transaksi,
        biaya_parkir: transaksi.biaya_parkir || 0,
        biaya_admin: transaksi.biaya_admin || 0,
        createdAt: new Date().toISOString()
    };
    data.push(newTransaksi);
    localStorage.setItem('ryufm_transaksi', JSON.stringify(data));

    updateDompetSaldo(transaksi.dompet, transaksi.nominal, transaksi.tipe);

    return newTransaksi;
}

async function updateTransaksi(id, updatedData) {
    if (useSupabase()) {
        const supabase = getSupabase();

        // Get old transaksi first
        const { data: oldData } = await supabase.from('transaksi').select('*').eq('id', id).single();

        if (oldData) {
            // Revert old saldo change
            const oldNominal = oldData.tipe === 'masuk' ? -oldData.nominal : oldData.nominal;
            await updateDompetSaldo(oldData.dompet, oldNominal, 'masuk');
        }

        const { data, error } = await supabase.from('transaksi').update({
            tipe: updatedData.tipe,
            nominal: updatedData.nominal,
            dompet: updatedData.dompet,
            kategori: updatedData.kategori,
            tanggal: updatedData.tanggal,
            catatan: updatedData.catatan,
            biaya_parkir: updatedData.biaya_parkir || 0,
            biaya_admin: updatedData.biaya_admin || 0
        }).eq('id', id).select().single();

        if (error) {
            console.error('Error updating transaksi in Supabase:', error);
            console.warn('Falling back to localStorage');
        } else {
            // Optimistically update cache
            if (_transaksiCache) {
                const idx = _transaksiCache.findIndex(t => t.id === id);
                if (idx !== -1) _transaksiCache[idx] = data;
            }
            // Apply new saldo change
            await updateDompetSaldo(updatedData.dompet, updatedData.nominal, updatedData.tipe);
            // Invalidate for accuracy
            _dompetSaldoCache = null;
            return data;
        }
    }

    // localStorage fallback
    const data = JSON.parse(localStorage.getItem('ryufm_transaksi') || '[]');
    const index = data.findIndex(t => t.id === id);

    if (index !== -1) {
        const oldTransaksi = data[index];

        const oldNominal = oldTransaksi.tipe === 'masuk' ? -oldTransaksi.nominal : oldTransaksi.nominal;
        updateDompetSaldo(oldTransaksi.dompet, oldNominal, 'masuk');

        data[index] = { 
            ...data[index], 
            ...updatedData,
            biaya_parkir: updatedData.biaya_parkir || 0,
            biaya_admin: updatedData.biaya_admin || 0
        };
        updateDompetSaldo(updatedData.dompet, updatedData.nominal, updatedData.tipe);

        localStorage.setItem('ryufm_transaksi', JSON.stringify(data));
        return data[index];
    }
    return null;
}

async function deleteTransaksi(id) {
    if (useSupabase()) {
        const supabase = getSupabase();

        // Get transaksi first
        const { data: transaksi } = await supabase.from('transaksi').select('*').eq('id', id).single();

        if (transaksi) {
            // Revert saldo change
            const nominal = transaksi.tipe === 'masuk' ? -transaksi.nominal : transaksi.nominal;
            await updateDompetSaldo(transaksi.dompet, nominal, 'masuk');
        }

        const { error } = await supabase.from('transaksi').delete().eq('id', id);

        if (error) {
            console.error('Error deleting transaksi from Supabase:', error);
            console.warn('Falling back to localStorage');
        } else {
            // Optimistically update cache
            if (_transaksiCache) _transaksiCache = _transaksiCache.filter(t => t.id !== id);
            // Invalidate for accuracy
            _dompetSaldoCache = null;
            return true;
        }
    }

    // localStorage fallback
    const data = JSON.parse(localStorage.getItem('ryufm_transaksi') || '[]');
    const index = data.findIndex(t => t.id === id);

    if (index !== -1) {
        const transaksi = data[index];

        const nominal = transaksi.tipe === 'masuk' ? -transaksi.nominal : transaksi.nominal;
        updateDompetSaldo(transaksi.dompet, nominal, 'masuk');

        data.splice(index, 1);
        localStorage.setItem('ryufm_transaksi', JSON.stringify(data));
        return true;
    }
    return false;
}

// Dompet Saldo
async function getDompetSaldo() {
    if (_dompetSaldoCache) return _dompetSaldoCache;

    if (useSupabase()) {
        const supabase = getSupabase();
        // Hitung saldo otomatis dari transaksi (masuk - keluar) per dompet
        const { data, error } = await supabase.from('transaksi').select('dompet, tipe, nominal');

        if (error) {
            console.error('Error fetching transaksi for saldo:', error);
        } else {
            const saldo = {
                'BCA': 0, 'BSI': 0, 'DANA': 0, 'JAGO': 0, 'CASH': 0
            };
            (data || []).forEach(t => {
                const dompet = t.dompet;
                const nominal = parseFloat(t.nominal) || 0;
                if (dompet && saldo.hasOwnProperty(dompet)) {
                    if (t.tipe === 'masuk') {
                        saldo[dompet] += nominal;
                    } else {
                        saldo[dompet] -= nominal;
                    }
                }
            });
            _dompetSaldoCache = saldo;
            return _dompetSaldoCache;
        }
    }

    // localStorage fallback
    _dompetSaldoCache = JSON.parse(localStorage.getItem('ryufm_dompet_saldo') || '{}');
    return _dompetSaldoCache;
}

async function updateDompetSaldo(dompet, nominal, tipe) {
    // Update cache first for instant display
    if (!_dompetSaldoCache) {
        _dompetSaldoCache = { 'BCA': 0, 'BSI': 0, 'DANA': 0, 'JAGO': 0, 'CASH': 0 };
    }
    if (!_dompetSaldoCache[dompet]) _dompetSaldoCache[dompet] = 0;

    if (tipe === 'masuk') {
        _dompetSaldoCache[dompet] += nominal;
    } else {
        _dompetSaldoCache[dompet] -= nominal;
    }

    // Update Supabase dompet_saldo table (optional, for consistency)
    if (useSupabase()) {
        const supabase = getSupabase();
        const { data: current } = await supabase.from('dompet_saldo').select('*').eq('dompet', dompet).single();
        if (current) {
            await supabase.from('dompet_saldo').update({ saldo: _dompetSaldoCache[dompet] }).eq('dompet', dompet);
        } else {
            await supabase.from('dompet_saldo').insert({ dompet, saldo: _dompetSaldoCache[dompet] });
        }
    }

    // localStorage fallback
    if (!useSupabase()) {
        localStorage.setItem('ryufm_dompet_saldo', JSON.stringify(_dompetSaldoCache));
    }
}

async function getTotalSaldo() {
    const saldo = await getDompetSaldo();
    return Object.values(saldo).reduce((sum, val) => sum + val, 0);
}

// Budget CRUD
async function getBudget(userId, month, year) {
    let cache = _budgetCache;
    if (!cache) {
        if (useSupabase()) {
            const supabase = getSupabase();
            const { data, error } = await supabase.from('budget').select('*');
            if (error) {
                console.error('Error fetching budget:', error);
            } else {
                cache = data || [];
                _budgetCache = cache;
            }
        }

        if (!cache) {
            // localStorage fallback
            const budget = JSON.parse(localStorage.getItem('ryufm_budget') || '[]');
            cache = budget;
            _budgetCache = cache;
        }
    }

    if (month && year) {
        return cache.filter(b => b.bulan == month && b.tahun == year);
    }
    return cache;
}

async function addBudget(budget) {
    _budgetCache = null; // invalidate cache
    console.log('[addBudget] Input:', budget);
    if (useSupabase()) {
        const supabase = getSupabase();
        console.log('[addBudget] Inserting to Supabase...');
        const { data, error } = await supabase.from('budget').insert({
            user_id: budget.user,
            bulan: budget.bulan,
            tahun: budget.tahun,
            kategori: budget.kategori,
            budget_amount: budget.budget
        }).select().single();

        console.log('[addBudget] Supabase result:', { data, error });
        if (error) {
            console.error('Error adding budget:', error);
            return null;
        }
        return data;
    }

    // localStorage fallback
    const data = JSON.parse(localStorage.getItem('ryufm_budget') || '[]');
    const newBudget = {
        id: Date.now().toString(),
        ...budget,
        createdAt: new Date().toISOString()
    };
    data.push(newBudget);
    localStorage.setItem('ryufm_budget', JSON.stringify(data));
    return newBudget;
}

async function updateBudget(id, updatedData) {
    _budgetCache = null; // invalidate cache
    if (useSupabase()) {
        const supabase = getSupabase();
        const { data, error } = await supabase.from('budget').update({
            bulan: updatedData.bulan,
            tahun: updatedData.tahun,
            kategori: updatedData.kategori,
            budget_amount: updatedData.budget
        }).eq('id', id).select().single();

        if (error) {
            console.error('Error updating budget:', error);
            return null;
        }
        return data;
    }

    // localStorage fallback
    const data = JSON.parse(localStorage.getItem('ryufm_budget') || '[]');
    const index = data.findIndex(b => b.id === id);

    if (index !== -1) {
        data[index] = { ...data[index], ...updatedData };
        localStorage.setItem('ryufm_budget', JSON.stringify(data));
        return data[index];
    }
    return null;
}

async function deleteBudget(id) {
    _budgetCache = null; // invalidate cache
    if (useSupabase()) {
        const supabase = getSupabase();
        const { error } = await supabase.from('budget').delete().eq('id', id);

        if (error) {
            console.error('Error deleting budget:', error);
            return false;
        }
        return true;
    }

    // localStorage fallback
    const data = JSON.parse(localStorage.getItem('ryufm_budget') || '[]');
    const index = data.findIndex(b => b.id === id);

    if (index !== -1) {
        data.splice(index, 1);
        localStorage.setItem('ryufm_budget', JSON.stringify(data));
        return true;
    }
    return false;
}

async function getBudgetRealisasi(budgetItem) {
    // Use cached transaksi if available
    let transaksi = _transaksiCache;
    if (!transaksi) {
        if (useSupabase()) {
            const supabase = getSupabase();
            const { data } = await supabase.from('transaksi').select('*');
            transaksi = data || [];
        } else {
            transaksi = JSON.parse(localStorage.getItem('ryufm_transaksi') || '[]');
        }
    }

    const realisasi = transaksi
        .filter(t => {
            const tDate = new Date(t.tanggal);
            // Use UTC methods to match the stored date format (YYYY-MM-DD)
            const tMonth = tDate.getUTCMonth() + 1;
            const tYear = tDate.getUTCFullYear();
            return t.tipe === 'keluar' &&
                   t.kategori === budgetItem.kategori &&
                   tMonth == budgetItem.bulan &&
                   tYear == budgetItem.tahun;
        })
        .reduce((sum, t) => sum + parseFloat(t.nominal), 0);

    return realisasi;
}

// Tabungan CRUD
async function getTabungan(userId) {
    if (_tabunganCache) return _tabunganCache;

    if (useSupabase()) {
        const supabase = getSupabase();
        const { data, error } = await supabase.from('tabungan').select('*');
        if (error) {
            console.error('Error fetching tabungan:', error);
        } else {
            _tabunganCache = data || [];
            return _tabunganCache;
        }
    }

    // localStorage fallback
    const tabungan = JSON.parse(localStorage.getItem('ryufm_tabungan') || '[]');
    _tabunganCache = tabungan;
    return _tabunganCache;
}

async function addTabungan(tabungan) {
    console.log('[addTabungan] Called with:', tabungan);
    console.log('[addTabungan] useSupabase:', useSupabase());

    if (useSupabase()) {
        const supabase = getSupabase();
        console.log('[addTabungan] Supabase client:', supabase ? 'OK' : 'NULL');

        const insertData = {
            nama: tabungan.nama,
            kategori: tabungan.kategori,
            satuan: tabungan.satuan,
            nominal: tabungan.nominal,
            jumlah: tabungan.jumlah,
            dompet: tabungan.dompet,
            catatan: tabungan.catatan,
            pemilik_id: tabungan.pemilik,
            tanggal_mulai: tabungan.tanggalMulai
        };

        console.log('[addTabungan] Insert data:', insertData);

        const { data, error } = await supabase.from('tabungan').insert(insertData).select().single();
        
        console.log('[addTabungan] Supabase response:', { data, error });

        if (error) {
            console.error('[addTabungan] Error adding tabungan:', error);
            console.error('[addTabungan] Error details:', JSON.stringify(error, null, 2));
            return null;
        }

        console.log('[addTabungan] Success! Data:', data);
        return data;
    }
    
    // localStorage fallback
    console.log('[addTabungan] Using localStorage fallback');
    const data = JSON.parse(localStorage.getItem('ryufm_tabungan') || '[]');
    const newTabungan = {
        id: Date.now().toString(),
        ...tabungan,
        createdAt: new Date().toISOString()
    };
    data.push(newTabungan);
    localStorage.setItem('ryufm_tabungan', JSON.stringify(data));
    return newTabungan;
}

async function updateTabungan(id, updatedData) {
    if (useSupabase()) {
        const supabase = getSupabase();
        const payload = {
            nama: updatedData.nama,
            saldo: updatedData.saldo,
            tanggal_mulai: updatedData.tanggalMulai
        };
        if (updatedData.kategori !== undefined) payload.kategori = updatedData.kategori;
        if (updatedData.satuan !== undefined) payload.satuan = updatedData.satuan;

        const { data, error } = await supabase.from('tabungan').update(payload).eq('id', id).select().single();
        
        if (error) {
            console.error('Error updating tabungan:', error);
            return null;
        }
        return data;
    }
    
    // localStorage fallback
    const data = JSON.parse(localStorage.getItem('ryufm_tabungan') || '[]');
    const index = data.findIndex(t => t.id === id);
    
    if (index !== -1) {
        data[index] = { ...data[index], ...updatedData };
        localStorage.setItem('ryufm_tabungan', JSON.stringify(data));
        return data[index];
    }
    return null;
}

async function deleteTabungan(id) {
    console.log('[deleteTabungan] Deleting tabungan:', id);
    
    if (useSupabase()) {
        const supabase = getSupabase();
        
        // 1. Get tabungan data first (untuk cari transaksi terkait)
        const { data: tabungan, error: fetchError } = await supabase
            .from('tabungan')
            .select('*')
            .eq('id', id)
            .single();
        
        if (fetchError) {
            console.error('[deleteTabungan] Error fetching tabungan:', fetchError);
            return false;
        }
        
        console.log('[deleteTabungan] Tabungan data:', tabungan);
        
        // 2. Cari dan hapus transaksi terkait
        // Match berdasarkan: kategori, tanggal, dompet, dan tipe = keluar
        if (tabungan) {
            const { data: transaksi, error: transaksiError } = await supabase
                .from('transaksi')
                .select('*')
                .eq('kategori', tabungan.kategori)
                .eq('tanggal', tabungan.tanggal_mulai)
                .eq('dompet', tabungan.dompet)
                .eq('tipe', 'keluar');
            
            if (transaksiError) {
                console.error('[deleteTabungan] Error fetching transaksi:', transaksiError);
            } else if (transaksi && transaksi.length > 0) {
                console.log('[deleteTabungan] Found related transaksi:', transaksi);
                
                // Hapus transaksi yang match
                for (const t of transaksi) {
                    console.log('[deleteTabungan] Deleting transaksi:', t.id);
                    await deleteTransaksi(t.id);
                }
            } else {
                console.log('[deleteTabungan] No related transaksi found');
            }
        }
        
        // 3. Hapus tabungan
        const { error: deleteError } = await supabase
            .from('tabungan')
            .delete()
            .eq('id', id);
        
        if (deleteError) {
            console.error('[deleteTabungan] Error deleting tabungan:', deleteError);
            return false;
        }
        
        console.log('[deleteTabungan] Successfully deleted tabungan and related transaksi');
        
        // Invalidate caches
        _tabunganCache = null;
        _transaksiCache = null;
        _dompetSaldoCache = null;
        
        return true;
    }

    // localStorage fallback
    const tabunganData = JSON.parse(localStorage.getItem('ryufm_tabungan') || '[]');
    const index = tabunganData.findIndex(t => t.id === id);

    if (index !== -1) {
        const tabungan = tabunganData[index];

        // Hapus transaksi terkait
        const transaksiData = JSON.parse(localStorage.getItem('ryufm_transaksi') || '[]');
        const updatedTransaksi = transaksiData.filter(t => {
            // Hapus transaksi yang match dengan tabungan ini
            return !(
                t.kategori === tabungan.kategori &&
                t.tanggal === tabungan.tanggal_mulai &&
                t.dompet === tabungan.dompet &&
                t.tipe === 'keluar'
            );
        });
        localStorage.setItem('ryufm_transaksi', JSON.stringify(updatedTransaksi));

        // Hapus tabungan
        tabunganData.splice(index, 1);
        localStorage.setItem('ryufm_tabungan', JSON.stringify(tabunganData));

        // Invalidate caches
        _tabunganCache = null;
        _transaksiCache = null;
        _dompetSaldoCache = null;

        return true;
    }

    return false;
}

async function withdrawTabungan(id, dompetTujuan) {
    console.log('[withdrawTabungan] Withdrawing tabungan:', id, 'to dompet:', dompetTujuan);

    try {
        if (useSupabase()) {
            const supabase = getSupabase();

            // 1. Get tabungan data first
            const { data: tabungan, error: fetchError } = await supabase
                .from('tabungan')
                .select('*')
                .eq('id', id)
                .single();

            if (fetchError) {
                console.error('[withdrawTabungan] Error fetching tabungan:', fetchError);
                throw new Error('Gagal mengambil data tabungan: ' + fetchError.message);
            }

            console.log('[withdrawTabungan] Tabungan data:', tabungan);

            if (!tabungan) {
                throw new Error('Tabungan tidak ditemukan dengan id: ' + id);
            }

            // 2. Hitung nominal yang akan ditarik
            const isEmas = (tabungan.satuan || '') === 'gram';
            const nominalTarik = isEmas ? parseFloat(tabungan.jumlah) : (parseFloat(tabungan.nominal) * parseFloat(tabungan.jumlah));
            console.log('[withdrawTabungan] Nominal to withdraw:', nominalTarik, 'isEmas:', isEmas);

            if (!nominalTarik || isNaN(nominalTarik)) {
                throw new Error('Nominal tidak valid: ' + nominalTarik);
            }

            // 3. Buat transaksi masuk baru menggunakan addTransaksi (yang sudah handle update saldo)
            const newTransaksi = {
                tanggal: getLocalDateString(),
                tipe: 'masuk',
                kategori: 'Tabungan',
                nominal: nominalTarik,
                dompet: dompetTujuan,
                catatan: `Penarikan dari tabungan ${tabungan.nama}`
            };
            await addTransaksi(newTransaksi);

            console.log('[withdrawTabungan] Transaksi inserted successfully');

            // 4. Hapus tabungan (biarkan transaksi keluar tetap ada sebagai history)
            const { error: deleteError } = await supabase
                .from('tabungan')
                .delete()
                .eq('id', id);

            if (deleteError) {
                console.error('[withdrawTabungan] Error deleting tabungan:', deleteError);
                throw new Error('Gagal menghapus tabungan: ' + deleteError.message);
            }

            console.log('[withdrawTabungan] Successfully withdrawn tabungan');

            // Invalidate caches
            _tabunganCache = null;
            _transaksiCache = null;
            _dompetSaldoCache = null;

            return true;
        }

        // localStorage fallback
        const tabunganData = JSON.parse(localStorage.getItem('ryufm_tabungan') || '[]');
        const index = tabunganData.findIndex(t => t.id === id);

        if (index === -1) {
            throw new Error('Tabungan tidak ditemukan di localStorage');
        }

        const tabungan = tabunganData[index];

        // Hitung nominal yang akan ditarik
        const isEmas = (tabungan.satuan || '') === 'gram';
        const nominalTarik = isEmas ? parseFloat(tabungan.jumlah) : (parseFloat(tabungan.nominal) * parseFloat(tabungan.jumlah));

        // Buat transaksi masuk baru
        const transaksiData = JSON.parse(localStorage.getItem('ryufm_transaksi') || '[]');
        const newTransaksi = {
            id: Date.now().toString(),
            tanggal: getLocalDateString(),
            tipe: 'masuk',
            kategori: 'Tabungan',
            nominal: nominalTarik,
            dompet: dompetTujuan,
            catatan: `Penarikan dari tabungan ${tabungan.nama}`
        };
        transaksiData.push(newTransaksi);
        localStorage.setItem('ryufm_transaksi', JSON.stringify(transaksiData));

        // Hapus tabungan (biarkan transaksi keluar tetap ada sebagai history)
        tabunganData.splice(index, 1);
        localStorage.setItem('ryufm_tabungan', JSON.stringify(tabunganData));

        // Invalidate caches
        _tabunganCache = null;
        _transaksiCache = null;
        _dompetSaldoCache = null;

        return true;
    } catch (err) {
        console.error('[withdrawTabungan] Exception:', err);
        throw err; // Re-throw to show in alert
    }
}

async function updateTabunganSaldo(id, amount) {
    if (useSupabase()) {
        const supabase = getSupabase();
        
        // Get current tabungan
        const { data: current } = await supabase.from('tabungan').select('*').eq('id', id).single();
        
        if (current) {
            const newSaldo = parseFloat(current.saldo) + amount;
            const { data, error } = await supabase.from('tabungan').update({ saldo: newSaldo }).eq('id', id).select().single();
            
            if (error) {
                console.error('Error updating tabungan saldo:', error);
                return null;
            }
            return data;
        }
        return null;
    }
    
    // localStorage fallback
    const data = JSON.parse(localStorage.getItem('ryufm_tabungan') || '[]');
    const index = data.findIndex(t => t.id === id);
    
    if (index !== -1) {
        data[index].saldo += amount;
        localStorage.setItem('ryufm_tabungan', JSON.stringify(data));
        return data[index];
    }
    return null;
}

// User Profile Update
async function updateUserProfile(userId, updates) {
    if (useSupabase()) {
        const supabase = getSupabase();
        const { data, error } = await supabase
            .from('users')
            .update(updates)
            .eq('id', userId)
            .select()
            .single();

        if (error) {
            console.error('Error updating user profile:', error);
            return null;
        }
        return data;
    }

    // localStorage fallback - update USERS object and localStorage
    const stored = localStorage.getItem('ryufm_current_user');
    if (stored) {
        const user = JSON.parse(stored);
        if (user.id === userId) {
            Object.assign(user, updates);
            localStorage.setItem('ryufm_current_user', JSON.stringify(user));
            // Also update in USERS object
            const key = Object.keys(USERS).find(k => USERS[k].id === userId);
            if (key) {
                Object.assign(USERS[key], updates);
            }
            return user;
        }
    }
    return null;
}

// Utility functions
function formatCurrency(amount) {
    return new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        minimumFractionDigits: 0
    }).format(amount);
}

function formatDate(dateString) {
    const date = new Date(dateString);
    // Use UTC methods to ensure consistent display regardless of timezone
    const day = date.getUTCDate();
    const month = date.getUTCMonth();
    const year = date.getUTCFullYear();

    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    return `${day} ${monthNames[month]} ${year}`;
}

// Initialize on load
initializeData();
