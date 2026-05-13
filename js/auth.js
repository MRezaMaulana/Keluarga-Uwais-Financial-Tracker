// Authentication System

let currentUser = null;
let supabaseUser = null;

async function login(username, password) {
    console.log('[Login] Starting login for:', username);
    // If Supabase is configured, only use Supabase auth
    if (useSupabase()) {
        return await loginSupabase(username, password);
    }
    // Otherwise use local auth
    return loginLocal(username, password);
}

function loginLocal(username, password) {
    const user = Object.values(USERS).find(u => u.username === username);
    
    if (user) {
        // Check against default password from USERS object
        if (user.password === password) {
            currentUser = user;
            localStorage.setItem('ryufm_current_user', JSON.stringify(user));
            // Set flag so useSupabase() returns true and data goes to Supabase
            localStorage.setItem('ryufm_supabase_session', JSON.stringify({ local: true }));
            return { success: true, user };
        }
    }
    
    return { success: false, message: 'Username atau password salah' };
}

async function loginSupabase(username, password) {
    const supabase = getSupabase();
    if (!supabase) {
        return { success: false, message: 'Supabase tidak terkonfigurasi' };
    }

    // Query user from Supabase
    const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('username', username)
        .single();

    if (error || !data) {
        return { success: false, message: 'Username atau password salah' };
    }

    // Check password
    if (data.password !== password) {
        return { success: false, message: 'Username atau password salah' };
    }

    // Create user object matching the local USERS structure
    const user = {
        id: data.id,
        name: data.name,
        username: data.username,
        password: data.password,
        role: data.role,
        canViewAll: data.can_view_all,
        canEditAll: data.can_edit_all,
        readOnly: data.read_only,
        avatar_url: data.avatar_url,
        bg_url: data.bg_url
    };

    currentUser = user;
    localStorage.setItem('ryufm_current_user', JSON.stringify(user));
    localStorage.setItem('ryufm_supabase_session', JSON.stringify({ supabase: true }));

    return { success: true, user };
}

async function logout() {
    // Remove realtime channels
    if (typeof _realtimeChannels !== 'undefined' && _realtimeChannels.length > 0) {
        const supabase = getSupabase();
        if (supabase) {
            _realtimeChannels.forEach(ch => supabase.removeChannel(ch));
        }
        _realtimeChannels = [];
    }
    // Reset caches
    if (typeof _transaksiCache !== 'undefined') _transaksiCache = null;
    if (typeof _dompetSaldoCache !== 'undefined') _dompetSaldoCache = null;
    if (typeof _budgetCache !== 'undefined') _budgetCache = null;
    if (typeof _tabunganCache !== 'undefined') _tabunganCache = null;

    currentUser = null;
    localStorage.removeItem('ryufm_current_user');
    localStorage.removeItem('ryufm_supabase_session');
    sessionStorage.removeItem('tabungan_unlocked');
    // Show login button instead of login screen
    const loginBtn = document.getElementById('login-btn');
    const mainApp = document.getElementById('main-app');
    const loginScreen = document.getElementById('login-screen');
    const bgSlider = document.querySelector('.login-bg-slider');
    if (loginBtn) loginBtn.classList.remove('hidden');
    if (mainApp) mainApp.classList.add('hidden');
    if (loginScreen) loginScreen.classList.add('hidden');
    // Show slider again when logged out
    if (bgSlider) bgSlider.classList.remove('hidden');
}

async function getCurrentUser() {
    if (!currentUser) {
        const stored = localStorage.getItem('ryufm_current_user');
        if (stored) {
            const cached = JSON.parse(stored);
            // Check if this is a Supabase session - if so, use cached data with updated password
            const supabaseSession = localStorage.getItem('ryufm_supabase_session');
            if (supabaseSession) {
                currentUser = cached;
            } else {
                // For local auth, look up fresh user data from USERS
                const fresh = Object.values(USERS).find(u => u.username === cached.username);
                if (fresh) {
                    currentUser = fresh;
                } else {
                    currentUser = cached;
                }
            }
        }
    }

    // Refresh avatar_url and bg_url from Supabase if configured
    if (currentUser && useSupabase()) {
        const supabase = getSupabase();
        if (supabase) {
            try {
                const { data, error } = await supabase
                    .from('users')
                    .select('avatar_url, bg_url')
                    .eq('id', currentUser.id)
                    .single();
                if (!error && data) {
                    currentUser.avatar_url = data.avatar_url;
                    currentUser.bg_url = data.bg_url;
                    localStorage.setItem('ryufm_current_user', JSON.stringify(currentUser));
                }
            } catch (e) {
                console.warn('Failed to refresh user profile images:', e);
            }
        }
    }

    return currentUser;
}

async function checkAuth() {
    const user = await getCurrentUser();
    if (user) {
        await showMainApp();
        if (typeof initRealtimeSubscriptions === 'function') {
            await initRealtimeSubscriptions(user.id);
        }
        if (typeof loadHomeScreen === 'function') {
            await loadHomeScreen();
        }
        return true;
    } else {
        // Show login button instead of login screen
        const loginBtn = document.getElementById('login-btn');
        const mainApp = document.getElementById('main-app');
        if (loginBtn) loginBtn.classList.remove('hidden');
        if (mainApp) mainApp.classList.add('hidden');
        return false;
    }
}

function showLoginScreen() {
    const loginScreen = document.getElementById('login-screen');
    const mainApp = document.getElementById('main-app');
    const loginBtn = document.getElementById('login-btn');
    if (loginScreen) loginScreen.classList.remove('hidden');
    if (mainApp) mainApp.classList.add('hidden');
    if (loginBtn) loginBtn.classList.add('hidden');
}

async function showMainApp() {
    const loginScreen = document.getElementById('login-screen');
    const mainApp = document.getElementById('main-app');
    const loginBtn = document.getElementById('login-btn');
    const bgSlider = document.querySelector('.login-bg-slider');
    if (loginScreen) loginScreen.classList.add('hidden');
    if (mainApp) mainApp.classList.remove('hidden');
    if (loginBtn) loginBtn.classList.add('hidden');
    // Hide slider when logged in
    if (bgSlider) bgSlider.classList.add('hidden');

    const user = await getCurrentUser();
    if (!user) return;

    const currentUserName = document.getElementById('current-user-name');
    const profileName = document.getElementById('profile-name');
    const profileRole = document.getElementById('profile-role');
    const infoRole = document.getElementById('info-role');
    const infoUsername = document.getElementById('info-username');

    if (currentUserName) currentUserName.textContent = user.name;
    if (profileName) profileName.textContent = user.name;
    if (profileRole) profileRole.textContent = user.role === 'admin' ? 'Admin' : user.role;
    if (infoRole) infoRole.textContent = user.role === 'admin' ? 'Admin' : user.role;
    if (infoUsername) infoUsername.textContent = user.username;

    // Display avatar
    const avatarImg = document.getElementById('profile-avatar-img');
    const avatarIcon = document.getElementById('profile-avatar-icon');
    const removeAvatarBtn = document.getElementById('remove-avatar-btn');
    if (avatarImg && avatarIcon && removeAvatarBtn) {
        if (user.avatar_url) {
            avatarImg.src = user.avatar_url;
            avatarImg.classList.remove('hidden');
            avatarIcon.classList.add('hidden');
            removeAvatarBtn.classList.remove('hidden');
        } else {
            avatarImg.classList.add('hidden');
            avatarIcon.classList.remove('hidden');
            removeAvatarBtn.classList.add('hidden');
        }
    }

    // Display background
    const profileCard = document.getElementById('profile-card');
    if (profileCard) {
        if (user.bg_url) {
            profileCard.style.backgroundImage = `url(${user.bg_url})`;
        } else {
            profileCard.style.backgroundImage = '';
        }
    }

    // All users can add data (input). Edit/delete restricted in app.js by role check.
    // Ensure add buttons are visible for all users
    const addTransaksiBtn = document.getElementById('add-transaksi-btn');
    const addBudgetBtn = document.getElementById('add-budget-btn');
    const addTabunganBtn = document.getElementById('add-tabungan-btn');
    const btnPemasukan = document.getElementById('btn-pemasukan');
    const btnPengeluaran = document.getElementById('btn-pengeluaran');

    if (addTransaksiBtn) addTransaksiBtn.classList.remove('hidden');
    if (addBudgetBtn) addBudgetBtn.classList.remove('hidden');
    if (addTabunganBtn) addTabunganBtn.classList.remove('hidden');
    if (btnPemasukan) btnPemasukan.classList.remove('hidden');
    if (btnPengeluaran) btnPengeluaran.classList.remove('hidden');

    // Show manage kategori button only for admin
    const manageKategoriBtn = document.getElementById('manage-kategori-btn');
    if (manageKategoriBtn) {
        if (user.role === 'admin') {
            manageKategoriBtn.classList.remove('hidden');
        } else {
            manageKategoriBtn.classList.add('hidden');
        }
    }
}

// Initialize auth
document.addEventListener('DOMContentLoaded', () => {
    const loginForm = document.getElementById('login-form');
    const loginBtn = document.getElementById('login-btn');
    const closeLoginBtn = document.getElementById('close-login-btn');
    if (!loginForm) return;

    // Login button click handler
    if (loginBtn) {
        loginBtn.addEventListener('click', () => {
            showLoginScreen();
        });
    }

    // Close login button click handler
    if (closeLoginBtn) {
        closeLoginBtn.addEventListener('click', () => {
            const loginScreen = document.getElementById('login-screen');
            const loginBtn = document.getElementById('login-btn');
            if (loginScreen) loginScreen.classList.add('hidden');
            if (loginBtn) loginBtn.classList.remove('hidden');
        });
    }

    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        console.log('Login form submitted');

        const userSelect = document.getElementById('user-select');
        const passwordInput = document.getElementById('password-input');
        if (!userSelect || !passwordInput) return;

        const userSelectValue = userSelect.value;
        const password = passwordInput.value;

        console.log('User selected:', userSelectValue);
        console.log('Password entered:', password ? '***' : 'empty');

        if (!userSelectValue) {
            Swal.fire({
                icon: 'warning',
                title: 'Perhatian',
                text: 'Pilih user terlebih dahulu',
                confirmButtonText: 'OK',
                allowOutsideClick: false
            });
            return;
        }

        const user = USERS[userSelectValue];
        console.log('User object:', user);

        const result = await login(user.username, password);
        console.log('Login result:', result);

        if (result.success) {
            console.log('Login successful, showing main app');
            await showMainApp();
            // Initialize realtime subscriptions for this user
            if (typeof initRealtimeSubscriptions === 'function') {
                await initRealtimeSubscriptions(result.user.id);
            }
            await loadHomeScreen();
        } else {
            console.log('Login failed:', result.message);
            Swal.fire({
                icon: 'error',
                title: 'Login Gagal',
                text: result.message,
                confirmButtonText: 'OK',
                allowOutsideClick: false
            });
        }
    });

    const logoutBtn = document.getElementById('logout-btn-profile');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', logout);
    }

    // Check if user is already logged in
    checkAuth();
});
