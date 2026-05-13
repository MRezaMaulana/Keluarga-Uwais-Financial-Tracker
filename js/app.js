// Main Application Logic

let editingTransaksiId = null;
let editingBudgetId = null;
let charts = {};

// Chart colors
const CHART_COLORS = [
    '#2563eb', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6',
    '#ec4899', '#06b6d4', '#84cc16', '#f97316', '#6366f1'
];

// Theme Management
let currentTheme = 'light';

// Helper function to get local date string (YYYY-MM-DD) in local timezone
function getLocalDateString(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function initTheme() {
    const savedTheme = localStorage.getItem('ryufm_theme') || 'light';
    setTheme(savedTheme);
}

function setTheme(theme) {
    currentTheme = theme;
    localStorage.setItem('ryufm_theme', theme);

    const root = document.documentElement;
    const body = document.body;
    const lightBtn = document.getElementById('light-mode-btn');
    const darkBtn = document.getElementById('dark-mode-btn');

    if (theme === 'dark') {
        root.style.setProperty('--bg', '#0f172a');
        root.style.setProperty('--surface', '#1e293b');
        root.style.setProperty('--text', '#f1f5f9');
        root.style.setProperty('--text-light', '#94a3b8');
        root.style.setProperty('--border', '#334155');
        // Set body background to dark when in dark mode
        body.style.backgroundColor = '#0f172a';
        if (lightBtn) lightBtn.disabled = false;
        if (darkBtn) darkBtn.disabled = true;
    } else {
        root.style.setProperty('--bg', '#f8fafc');
        root.style.setProperty('--surface', '#ffffff');
        root.style.setProperty('--text', '#1e293b');
        root.style.setProperty('--text-light', '#64748b');
        root.style.setProperty('--border', '#e2e8f0');
        // Set body background to white when in light mode
        body.style.backgroundColor = '#ffffff';
        if (lightBtn) lightBtn.disabled = true;
        if (darkBtn) darkBtn.disabled = false;
    }
}

function toggleTheme(theme) {
    if (theme !== currentTheme) {
        setTheme(theme);
    }
}

// Navigation
// Tabungan password protection
async function checkTabunganAccess() {
    if (sessionStorage.getItem('tabungan_unlocked') === 'true') {
        return true;
    }

    const user = await getCurrentUser();
    if (!user) return false;

    const result = await Swal.fire({
        title: 'Verifikasi Keamanan',
        text: 'Masukkan kata sandi untuk melihat Tabungan',
        input: 'password',
        inputPlaceholder: 'Kata sandi',
        inputAttributes: { autocapitalize: 'off', autocorrect: 'off' },
        showCancelButton: true,
        confirmButtonText: 'Buka',
        cancelButtonText: 'Batal',
        allowOutsideClick: false
    });

    if (!result.isConfirmed) return false;

    if (result.value === user.password) {
        sessionStorage.setItem('tabungan_unlocked', 'true');
        return true;
    }

    Swal.fire({
        icon: 'error',
        title: 'Kata Sandi Salah',
        text: 'Kata sandi yang Anda masukkan tidak cocok.',
        confirmButtonText: 'OK'
    });
    return false;
}

function navigateTo(screen) {
    // Hide all screens
    document.querySelectorAll('.content-screen').forEach(s => s.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    document.querySelectorAll('.sidebar-nav-item').forEach(n => n.classList.remove('active'));

    // Show target screen
    const targetScreen = document.getElementById(`${screen}-screen`);
    if (targetScreen) targetScreen.classList.add('active');

    // Update nav items
    document.querySelectorAll(`[data-screen="${screen}"]`).forEach(n => n.classList.add('active'));

    // Load screen data
    switch(screen) {
        case 'home':
            loadHomeScreen();
            break;
        case 'transaksi':
            loadTransaksiScreen();
            break;
        case 'planning':
            loadPlanningScreen();
            break;
        case 'tabungan':
            const tabunganList = document.getElementById('tabungan-list');
            const tabunganCategories = document.getElementById('tabungan-categories');
            if (tabunganList) {
                tabunganList.classList.add('hidden');
                tabunganList.innerHTML = '';
            }
            if (tabunganCategories) tabunganCategories.classList.remove('hidden');
            loadTabunganScreen();
            break;
        case 'profile':
            // Profile already loaded in auth
            break;
    }
}

// Home Screen
async function loadHomeScreen() {
    // Don't invalidate caches on view - only invalidate on data modifications
    // This allows cached data to load instantly
    const user = await getCurrentUser();

    // Load data in parallel for faster performance
    const [totalSaldo, dompetSaldo] = await Promise.all([
        getTotalSaldo(),
        getDompetSaldo()
    ]);

    const totalSaldoEl = document.getElementById('total-saldo');
    if (totalSaldoEl) totalSaldoEl.textContent = formatCurrency(totalSaldo);

    // Render dompet cards
    const dompetList = document.getElementById('dompet-list');
    if (dompetList) {
        dompetList.innerHTML = DOMPET.map(dompet => `
            <div class="dompet-card">
                <h3>${dompet}</h3>
                <p>${formatCurrency(dompetSaldo[dompet] || 0)}</p>
            </div>
        `).join('');
    }

    // Lazy render: only render chart for the active/default panel
    const activePanel = document.querySelector('.dashboard-panel.active');
    if (activePanel) {
        const dashType = activePanel.id.replace('dash-', '');
        // Use requestAnimationFrame for smoother rendering
        requestAnimationFrame(() => {
            setTimeout(() => {
                if (dashType === 'tren') renderTrenChart();
                else if (dashType === 'rencana') renderRencanaVsAktual();
                else if (dashType === 'kategori') renderKategoriChart();
            }, 50);
        });
    }
}

// Validate saldo cukup for outgoing transactions
async function cekSaldoCukup(dompet, nominal) {
    const saldo = await getDompetSaldo();
    const current = saldo[dompet] || 0;
    return current >= nominal;
}

// Chart Helpers
function destroyChart(key) {
    if (charts[key]) {
        charts[key].destroy();
        charts[key] = null;
    }
}

function getSelectedMonthYear(prefix) {
    const monthEl = document.getElementById(prefix + '-month');
    const yearEl = document.getElementById(prefix + '-year');
    if (!monthEl || !yearEl) {
        const now = new Date();
        return { month: now.getMonth() + 1, year: now.getFullYear() };
    }
    const month = monthEl.value;
    const year = yearEl.value;
    return { month: parseInt(month), year: parseInt(year) };
}

async function getFilteredTransaksi(tipe, force = false) {
    if (force) _transaksiCache = null;
    const user = await getCurrentUser();
    const all = await getTransaksi(user.id);
    return all.filter(t => t.tipe === tipe);
}

// Chart empty message helper
function setChartEmpty(chartId, isEmpty, message = 'Tidak ada data') {
    const canvas = document.getElementById('chart-' + chartId);
    if (!canvas) return;

    const wrapper = canvas.parentElement;
    if (!wrapper) return;

    let emptyEl = wrapper.querySelector('.chart-empty-msg');
    if (isEmpty) {
        if (!emptyEl) {
            emptyEl = document.createElement('div');
            emptyEl.className = 'chart-empty-msg';
            emptyEl.style.cssText = 'display:flex;align-items:center;justify-content:center;height:100%;color:var(--text-light);font-size:14px;text-align:center;padding:20px;';
            emptyEl.textContent = message;
            wrapper.appendChild(emptyEl);
        }
        canvas.style.display = 'none';
        emptyEl.style.display = 'flex';
    } else {
        canvas.style.display = 'block';
        if (emptyEl) emptyEl.style.display = 'none';
    }
}

// 1. Tren Pengeluaran (horizontal bar, days 1-31 on Y)
async function renderTrenChart() {
    if (typeof invalidateCaches === 'function') invalidateCaches('transaksi');
    const { month, year } = getSelectedMonthYear('tren');
    const keluar = await getFilteredTransaksi('keluar');
    const filtered = keluar.filter(t => {
        if (t.kategori === 'Pindah Dompet') return false;
        const d = new Date(t.tanggal);
        // Use UTC methods to match the stored date format (YYYY-MM-DD)
        const dMonth = d.getUTCMonth() + 1;
        const dYear = d.getUTCFullYear();
        return dMonth === month && dYear === year;
    });

    if (filtered.length === 0) {
        setChartEmpty('tren', true, 'Tidak ada pengeluaran pada periode ini');
        destroyChart('tren');
        return;
    }
    setChartEmpty('tren', false);

    // Group by day
    const daily = {};
    for (let i = 1; i <= 31; i++) daily[i] = 0;
    filtered.forEach(t => {
        const day = new Date(t.tanggal).getDate();
        daily[day] += t.nominal;
    });

    const labels = Object.keys(daily).map(d => 'Tgl ' + d);
    const data = Object.values(daily);

    destroyChart('tren');
    const canvas = document.getElementById('chart-tren');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    charts['tren'] = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: 'Pengeluaran (Rp)',
                data: data,
                backgroundColor: 'rgba(239, 68, 68, 0.7)',
                borderColor: '#ef4444',
                borderWidth: 1,
                borderRadius: 4
            }]
        },
        options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: function(context) {
                            return 'Rp ' + context.raw.toLocaleString('id-ID');
                        }
                    }
                }
            },
            scales: {
                x: {
                    beginAtZero: true,
                    ticks: {
                        callback: function(value) {
                            if (value >= 1000000) return (value / 1000000) + 'jt';
                            if (value >= 1000) return (value / 1000) + 'rb';
                            return value;
                        }
                    }
                }
            }
        }
    });
}

// 2. Rencana vs Aktual (grouped bar)
async function renderRencanaVsAktual() {
    if (typeof invalidateCaches === 'function') invalidateCaches('all');
    const { month, year } = getSelectedMonthYear('rencana');
    const budget = await getBudget(null, month, year);
    const keluar = await getFilteredTransaksi('keluar');

    const actual = {};
    keluar.filter(t => {
        if (t.kategori === 'Pindah Dompet') return false;
        const d = new Date(t.tanggal);
        // Use UTC methods to match the stored date format (YYYY-MM-DD)
        const dMonth = d.getUTCMonth() + 1;
        const dYear = d.getUTCFullYear();
        return dMonth === month && dYear === year;
    }).forEach(t => {
        actual[t.kategori] = (actual[t.kategori] || 0) + t.nominal;
    });

    // Get all unique categories from budget + actual
    const categories = [...new Set([...budget.map(b => b.kategori), ...Object.keys(actual)])];

    if (categories.length === 0) {
        setChartEmpty('rencana', true, 'Tidak ada data rencana atau aktual pada periode ini');
        destroyChart('rencana');
        return;
    }
    setChartEmpty('rencana', false);

    const budgetData = categories.map(c => {
        const b = budget.find(item => item.kategori === c);
        return b ? (b.budget_amount || b.budget || 0) : 0;
    });
    const actualData = categories.map(c => actual[c] || 0);

    destroyChart('rencana');
    const canvas = document.getElementById('chart-rencana');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    charts['rencana'] = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: categories,
            datasets: [
                {
                    label: 'Rencana',
                    data: budgetData,
                    backgroundColor: 'rgba(37, 99, 235, 0.7)',
                    borderColor: '#2563eb',
                    borderWidth: 1,
                    borderRadius: 4
                },
                {
                    label: 'Aktual',
                    data: actualData,
                    backgroundColor: 'rgba(239, 68, 68, 0.7)',
                    borderColor: '#ef4444',
                    borderWidth: 1,
                    borderRadius: 4
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                tooltip: {
                    callbacks: {
                        label: function(context) {
                            return context.dataset.label + ': Rp ' + context.raw.toLocaleString('id-ID');
                        }
                    }
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    ticks: {
                        callback: function(value) {
                            if (value >= 1000000) return (value / 1000000) + 'jt';
                            if (value >= 1000) return (value / 1000) + 'rb';
                            return value;
                        }
                    }
                }
            }
        }
    });
}

// 3. Kategori (donut)
async function renderKategoriChart() {
    if (typeof invalidateCaches === 'function') invalidateCaches('transaksi');
    const { month, year } = getSelectedMonthYear('kategori');
    const tipeInput = document.querySelector('input[name="kategori-tipe"]');
    const tipe = tipeInput ? tipeInput.value : 'keluar';
    const transaksi = await getFilteredTransaksi(tipe);
    const filtered = transaksi.filter(t => {
        if (t.kategori === 'Pindah Dompet') return false;
        const d = new Date(t.tanggal);
        // Use UTC methods to match the stored date format (YYYY-MM-DD)
        const dMonth = d.getUTCMonth() + 1;
        const dYear = d.getUTCFullYear();
        return dMonth === month && dYear === year;
    });

    if (filtered.length === 0) {
        const labelTipe = tipe === 'keluar' ? 'pengeluaran' : 'pemasukan';
        setChartEmpty('kategori', true, `Tidak ada ${labelTipe} pada periode ini`);
        destroyChart('kategori');
        return;
    }
    setChartEmpty('kategori', false);

    const byKategori = {};
    filtered.forEach(t => {
        byKategori[t.kategori] = (byKategori[t.kategori] || 0) + t.nominal;
    });

    const labels = Object.keys(byKategori);
    const data = Object.values(byKategori);
    const colors = labels.map((_, i) => CHART_COLORS[i % CHART_COLORS.length]);

    destroyChart('kategori');
    const canvas = document.getElementById('chart-kategori');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    charts['kategori'] = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: labels,
            datasets: [{
                data: data,
                backgroundColor: colors,
                borderWidth: 2,
                borderColor: '#ffffff'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '60%',
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: {
                        boxWidth: 12,
                        padding: 12,
                        font: { size: 12 }
                    }
                },
                tooltip: {
                    callbacks: {
                        label: function(context) {
                            const total = context.dataset.data.reduce((a, b) => a + b, 0);
                            const pct = ((context.raw / total) * 100).toFixed(1);
                            return context.label + ': Rp ' + context.raw.toLocaleString('id-ID') + ' (' + pct + '%)';
                        }
                    }
                }
            }
        }
    });
}

// Transaksi Screen
async function loadTransaksiScreen() {
    const user = await getCurrentUser();
    let transaksi = await getTransaksi(user.id);

    // Populate filter dropdowns
    const dompetFilter = document.getElementById('filter-dompet');
    if (dompetFilter) {
        dompetFilter.innerHTML = '<option value="">Semua Dompet</option>' +
            DOMPET.map(d => `<option value="${d}">${d}</option>`).join('');
    }

    const allKategori = await getKategori();
    const kategoriFilter = document.getElementById('filter-kategori');
    if (kategoriFilter) {
        kategoriFilter.innerHTML = '<option value="">Semua Kategori</option>' +
            allKategori.map(k => `<option value="${k.nama}">${k.nama}</option>`).join('');
    }

    const isAdmin = user && user.role === 'admin';
    const currentYear = new Date().getFullYear();
    const today = new Date();
    const twentyDaysAgo = new Date();
    twentyDaysAgo.setDate(today.getDate() - 20);
    twentyDaysAgo.setHours(0, 0, 0, 0);

    // Non-admin: hide data from previous years
    if (!isAdmin) {
        transaksi = transaksi.filter(t => {
            const txDate = new Date(t.tanggal);
            return txDate.getFullYear() >= currentYear;
        });
    }

    // Default: show only last 20 days when no filter is selected
    transaksi = transaksi.filter(t => {
        const txDate = new Date(t.tanggal);
        // Set txDate to start of day for accurate comparison
        txDate.setHours(0, 0, 0, 0);
        return txDate >= twentyDaysAgo;
    });

    await renderTransaksiList(transaksi);
}

async function renderTransaksiList(transaksi) {
    const list = document.getElementById('transaksi-list');
    if (!list) return;

    const user = await getCurrentUser();
    const isAdmin = user && user.role === 'admin';

    if (transaksi.length === 0) {
        list.innerHTML = '<p style="color: var(--text-light); text-align: center; padding: 40px;">Belum ada transaksi</p>';
        return;
    }

    list.innerHTML = transaksi.map(t => {
        let feeInfo = '';
        if (t.biaya_parkir && t.biaya_parkir > 0) {
            feeInfo = `• Biaya Parkir: ${formatCurrency(t.biaya_parkir)}`;
        } else if (t.biaya_admin && t.biaya_admin > 0) {
            feeInfo = `• Biaya Admin: ${formatCurrency(t.biaya_admin)}`;
        }

        return `
        <div class="transaction-item" data-id="${t.id}">
            <div class="transaction-info">
                <h4>${t.kategori}</h4>
                <p>${t.dompet} • ${formatDate(t.tanggal)} ${t.catatan ? '• ' + t.catatan : ''} ${feeInfo}</p>
                <p style="font-size: 11px; color: var(--text-light);">User: ${Object.values(USERS).find(u => u.id === (t.user_id || t.user))?.name || t.user_id || t.user}</p>
            </div>
            <div style="display:flex;align-items:center;gap:8px;">
                <div class="transaction-amount ${t.tipe}">
                    ${t.tipe === 'masuk' ? '+' : '-'}${formatCurrency(t.nominal)}
                </div>
                ${isAdmin ? `
                <div class="tx-actions">
                    <button class="tx-menu-btn" onclick="toggleTxDropdown(event, '${t.id}')">
                        <i class="fas fa-ellipsis-v"></i>
                    </button>
                    <div class="tx-dropdown" id="tx-dropdown-${t.id}">
                        <button class="tx-dropdown-item" onclick="handleTransaksiAction('edit', '${t.id}')">
                            <i class="fas fa-edit"></i> Edit
                        </button>
                        <button class="tx-dropdown-item delete" onclick="handleTransaksiAction('delete', '${t.id}')">
                            <i class="fas fa-trash"></i> Hapus
                        </button>
                    </div>
                </div>` : ''}
            </div>
        </div>
        `;
    }).join('');
}

function toggleTxDropdown(event, id) {
    event.stopPropagation();
    closeAllDropdowns();
    const dropdown = document.getElementById('tx-dropdown-' + id);
    if (dropdown) dropdown.classList.add('show');
}

function closeAllDropdowns() {
    document.querySelectorAll('.tx-dropdown.show').forEach(d => d.classList.remove('show'));
}

async function handleTransaksiAction(action, id) {
    closeAllDropdowns();
    if (action === 'edit') {
        await editTransaksi(id);
    } else if (action === 'delete') {
        showConfirmModal('Hapus Transaksi', 'Apakah Anda yakin ingin menghapus transaksi ini?', async () => {
            closeConfirmModal();
            // Show loading spinner
            Swal.fire({
                title: 'Memproses...',
                text: 'Mohon tunggu sebentar',
                allowOutsideClick: false,
                didOpen: () => {
                    Swal.showLoading();
                }
            });

            try {
                await deleteTransaksi(id);
                Swal.close();
                Swal.fire({
                    icon: 'success',
                    title: 'Berhasil',
                    text: 'Transaksi berhasil dihapus',
                    confirmButtonText: 'OK',
                    allowOutsideClick: false
                });
                await loadHomeScreen();
                await loadTransaksiScreen();
            } catch (error) {
                console.error('[Delete Transaksi] Error:', error);
                Swal.close();
                Swal.fire({
                    icon: 'error',
                    title: 'Gagal',
                    text: 'Gagal menghapus: ' + error.message,
                    confirmButtonText: 'OK',
                    allowOutsideClick: false
                });
            }
        });
    }
}

// Planning Screen
async function loadPlanningScreen() {
    const user = await getCurrentUser();

    // Ensure month/year defaults are set
    const monthSelect = document.getElementById('budget-month');
    const yearSelect = document.getElementById('budget-year');
    if (monthSelect && !monthSelect.value) {
        monthSelect.value = new Date().getMonth() + 1;
    }
    if (yearSelect && !yearSelect.value) {
        yearSelect.value = new Date().getFullYear();
    }

    const month = monthSelect ? monthSelect.value : new Date().getMonth() + 1;
    const year = yearSelect ? yearSelect.value : new Date().getFullYear();

    const budget = await getBudget(user.id, month, year);

    // Populate kategori dropdown
    const allKategori = await getKategori();
    const kategoriSelect = document.getElementById('budget-kategori');
    if (kategoriSelect) {
        kategoriSelect.innerHTML = '<option value="">Pilih Kategori</option>' +
            allKategori.filter(k => k.tipe === 'keluar').map(k => `<option value="${k.nama}">${k.nama}</option>`).join('');
    }

    renderBudgetList(budget);
}

async function renderBudgetList(budget) {
    const list = document.getElementById('budget-list');
    if (!list) return;

    const user = await getCurrentUser();
    const isAdmin = user && user.role === 'admin';

    if (budget.length === 0) {
        list.innerHTML = '<p style="color: var(--text-light); text-align: center; padding: 40px;">Belum ada budget</p>';
        return;
    }

    const budgetWithRealisasi = await Promise.all(budget.map(async b => {
        const realisasi = await getBudgetRealisasi(b);
        return { ...b, realisasi };
    }));

    list.innerHTML = budgetWithRealisasi.map(b => {
        const budgetAmount = b.budget_amount || b.budget;
        const selisih = budgetAmount - b.realisasi;
        const percentage = Math.min((b.realisasi / budgetAmount) * 100, 100);
        const isOver = b.realisasi > budgetAmount;

        return `
            <div class="budget-item" data-id="${b.id}">
                <div class="budget-header">
                    <h3>${b.kategori}</h3>
                    <div style="display:flex;align-items:center;gap:8px;">
                        <span style="color: ${isOver ? 'var(--danger)' : 'var(--success)'}; font-weight: 600;">
                            ${isOver ? 'Over Budget!' : 'OK'}
                        </span>
                        ${isAdmin ? `
                        <div class="tx-actions">
                            <button class="tx-menu-btn" onclick="toggleBudgetDropdown(event, '${b.id}')">
                                <i class="fas fa-ellipsis-v"></i>
                            </button>
                            <div class="tx-dropdown" id="budget-dropdown-${b.id}">
                                <button class="tx-dropdown-item" onclick="handleBudgetAction('edit', '${b.id}')">
                                    <i class="fas fa-edit"></i> Edit
                                </button>
                                <button class="tx-dropdown-item delete" onclick="handleBudgetAction('delete', '${b.id}')">
                                    <i class="fas fa-trash"></i> Hapus
                                </button>
                            </div>
                        </div>` : ''}
                    </div>
                </div>
                <div class="budget-progress">
                    <div class="budget-progress-bar ${isOver ? 'over' : ''}" style="width: ${percentage}%"></div>
                </div>
                <div class="budget-details">
                    <span>Budget: ${formatCurrency(budgetAmount)}</span>
                    <span>Realisasi: ${formatCurrency(b.realisasi)}</span>
                </div>
                <div class="budget-details">
                    <span>Selisih: ${formatCurrency(Math.abs(selisih))}</span>
                    <span>${selisih >= 0 ? 'Sisa' : 'Defisit'}</span>
                </div>
            </div>
        `;
    }).join('');
}

function toggleBudgetDropdown(event, id) {
    event.stopPropagation();
    closeAllDropdowns();
    const dropdown = document.getElementById('budget-dropdown-' + id);
    if (dropdown) dropdown.classList.add('show');
}

async function handleBudgetAction(action, id) {
    closeAllDropdowns();
    if (action === 'edit') {
        await editBudget(id);
    } else if (action === 'delete') {
        showConfirmModal('Hapus Budget', 'Apakah Anda yakin ingin menghapus budget ini?', async () => {
            closeConfirmModal();
            // Show loading spinner
            Swal.fire({
                title: 'Memproses...',
                text: 'Mohon tunggu sebentar',
                allowOutsideClick: false,
                didOpen: () => {
                    Swal.showLoading();
                }
            });

            try {
                await deleteBudget(id);
                Swal.close();
                Swal.fire({
                    icon: 'success',
                    title: 'Berhasil',
                    text: 'Budget berhasil dihapus',
                    confirmButtonText: 'OK',
                    allowOutsideClick: false
                });
                await loadPlanningScreen();
            } catch (error) {
                console.error('[Delete Budget] Error:', error);
                Swal.close();
                Swal.fire({
                    icon: 'error',
                    title: 'Gagal',
                    text: 'Gagal menghapus: ' + error.message,
                    confirmButtonText: 'OK',
                    allowOutsideClick: false
                });
            }
        });
    }
}

async function editBudget(id) {
    const user = await getCurrentUser();
    if (user && user.readOnly) return;

    const allBudget = await getBudget(null);
    const budget = allBudget.find(b => b.id === id);
    if (!budget) return;

    editingBudgetId = id;
    const budgetKategori = document.getElementById('budget-kategori');
    const budgetAmount = document.getElementById('budget-amount');
    const budgetModal = document.getElementById('budget-modal');
    if (budgetKategori) budgetKategori.value = budget.kategori;
    if (budgetAmount) budgetAmount.value = budget.budget_amount || budget.budget || 0;
    if (budgetModal) {
        const h2 = budgetModal.querySelector('h2');
        if (h2) h2.textContent = 'Edit Budget';
        budgetModal.classList.remove('hidden');
    }
}

// Tabungan Categories
const TABUNGAN_CATEGORIES = [
    { key: 'Tabungan Pendidikan', icon: 'fa-graduation-cap' },
    { key: 'Tabungan Kesehatan', icon: 'fa-heartbeat' },
    { key: 'Tabungan Rumah', icon: 'fa-home' },
    { key: 'Tabungan Emas', icon: 'fa-coins' },
    { key: 'Tabungan Jalan-jalan', icon: 'fa-plane' },
    { key: 'Tabungan Kendaraan', icon: 'fa-car' },
    { key: 'Tabungan Hari Tua', icon: 'fa-user-clock' },
    { key: 'Tabungan Lainnya', icon: 'fa-wallet' }
];

// Tabungan Screen
async function loadTabunganScreen() {
    const user = await getCurrentUser();
    const tabungan = await getTabungan(user.id);

    // Aggregate saldo per kategori (hitung dari semua record)
    const totals = {};
    TABUNGAN_CATEGORIES.forEach(cat => { 
        totals[cat.key] = { 
            saldo: 0, 
            satuan: 'rupiah', 
            count: 0 
        }; 
    });
    
    tabungan.forEach(t => {
        const k = t.kategori || 'Tabungan Lainnya';
        if (totals[k]) {
            const isEmas = t.satuan === 'gram';
            // Untuk emas: saldo = jumlah gram
            // Untuk non-emas: saldo = nominal × jumlah
            const itemSaldo = isEmas ? parseFloat(t.jumlah) : (parseFloat(t.nominal) * parseFloat(t.jumlah));
            totals[k].saldo += itemSaldo || 0;
            totals[k].satuan = t.satuan || 'rupiah';
            totals[k].count += 1;
        }
    });

    renderTabunganCategories(totals);
}

function renderTabunganCategories(totals) {
    const container = document.getElementById('tabungan-categories');
    container.innerHTML = TABUNGAN_CATEGORIES.map(cat => {
        const data = totals[cat.key];
        const isEmas = cat.key === 'Tabungan Emas';
        const saldoDisplay = isEmas
            ? `${data.saldo.toLocaleString('id-ID')} <small>gram</small>`
            : `${formatCurrency(data.saldo)}`;

        return `
            <div class="tabungan-category-card" data-kategori="${cat.key}">
                <div class="category-icon">
                    <i class="fas ${cat.icon}"></i>
                </div>
                <h3>${cat.key.replace('Tabungan ', '')}</h3>
                <div class="category-saldo">${saldoDisplay}</div>
            </div>
        `;
    }).join('');

    // Click to show detail items
    container.querySelectorAll('.tabungan-category-card').forEach(card => {
        card.addEventListener('click', () => {
            const kategori = card.dataset.kategori;
            showTabunganCategoryDetail(kategori);
        });
    });
}

async function showTabunganCategoryDetail(kategori) {
    const user = await getCurrentUser();
    const tabungan = await getTabungan(user.id);
    const filtered = tabungan.filter(t => (t.kategori || 'Tabungan Lainnya') === kategori);

    const tabunganCategories = document.getElementById('tabungan-categories');
    const list = document.getElementById('tabungan-list');
    if (tabunganCategories) tabunganCategories.classList.add('hidden');
    if (!list) return;
    list.classList.remove('hidden');

    if (filtered.length === 0) {
        list.innerHTML = `
            <p style="color: var(--text-light); text-align: center; padding: 40px;">Belum ada tabungan untuk kategori ini</p>
            <div style="text-align:center; margin-top: 12px;">
                <button class="btn btn-primary" id="btn-back-categories"><i class="fas fa-arrow-left"></i> Kembali</button>
            </div>
        `;
        const backBtn = document.getElementById('btn-back-categories');
        if (backBtn) backBtn.addEventListener('click', backToTabunganCategories);
        return;
    }

    const canEdit = user && user.role === 'admin';
    const isEmas = kategori === 'Tabungan Emas';

    // Hitung total saldo dari semua record
    let totalSaldo = 0;
    filtered.forEach(t => {
        const itemSaldo = isEmas ? parseFloat(t.jumlah) : (parseFloat(t.nominal) * parseFloat(t.jumlah));
        totalSaldo += itemSaldo || 0;
    });

    const totalSaldoDisplay = isEmas 
        ? `${totalSaldo.toLocaleString('id-ID', {minimumFractionDigits: 2, maximumFractionDigits: 4})} gram` 
        : formatCurrency(totalSaldo);

    list.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:16px;">
            <div style="display:flex;align-items:center;gap:8px;">
                <button class="btn btn-primary" id="btn-back-categories"><i class="fas fa-arrow-left"></i> Kembali</button>
                <h2 style="font-size:18px;margin:0;">${kategori}</h2>
            </div>
            <div style="text-align:right;">
                <small style="color:var(--text-light);display:block;">Total Saldo</small>
                <strong style="color:var(--primary);font-size:18px;">${totalSaldoDisplay}</strong>
            </div>
        </div>
    ` + filtered.map(t => {
        const itemSaldo = isEmas ? parseFloat(t.jumlah) : (parseFloat(t.nominal) * parseFloat(t.jumlah));
        const saldoDisplay = isEmas 
            ? `${itemSaldo.toLocaleString('id-ID', {minimumFractionDigits: 2, maximumFractionDigits: 4})} gram` 
            : formatCurrency(itemSaldo);
        const nominalDisplay = formatCurrency(t.nominal);
        const jumlahDisplay = isEmas 
            ? `${parseFloat(t.jumlah).toLocaleString('id-ID', {minimumFractionDigits: 2, maximumFractionDigits: 4})} gram`
            : `${parseFloat(t.jumlah).toLocaleString('id-ID')}x`;
        const actionsHtml = canEdit ? `
            <div class="tabungan-actions">
                <button class="btn btn-sm btn-primary withdraw-tabungan-btn" data-id="${t.id}"><i class="fas fa-hand-holding-usd"></i> Tarik</button>
            </div>
        ` : '';

        return `
            <div class="tabungan-item" data-id="${t.id}" style="width: 100%; max-width: 100%;">
                <div class="tabungan-header">
                    <h3 style="margin: 0 0 16px 0; font-size: 16px; color: var(--text); font-weight: 600;">${t.nama}</h3>
                </div>
                
                <div style="display: flex; flex-direction: column; gap: 0; margin-bottom: 16px; width: 100%;">
                    <div style="display: flex; justify-content: space-between; align-items: center; padding: 12px 0; border-bottom: 1px solid var(--border); width: 100%;">
                        <span style="color: var(--text-light); font-size: 14px;">Nominal</span>
                        <span style="font-weight: 600; color: var(--text); text-align: right;">${nominalDisplay}</span>
                    </div>
                    
                    <div style="display: flex; justify-content: space-between; align-items: center; padding: 12px 0; border-bottom: 1px solid var(--border); width: 100%;">
                        <span style="color: var(--text-light); font-size: 14px;">Jumlah</span>
                        <span style="font-weight: 600; color: var(--text); text-align: right;">${jumlahDisplay}</span>
                    </div>
                    
                    <div style="display: flex; justify-content: space-between; align-items: center; padding: 12px 0; border-bottom: 1px solid var(--border); width: 100%; background: rgba(37, 99, 235, 0.05);">
                        <span style="color: var(--text-light); font-size: 14px; font-weight: 600;">Saldo</span>
                        <span style="font-weight: 700; color: var(--primary); font-size: 16px; text-align: right;">${saldoDisplay}</span>
                    </div>
                    
                    <div style="display: flex; justify-content: space-between; align-items: center; padding: 12px 0; border-bottom: 1px solid var(--border); width: 100%;">
                        <span style="color: var(--text-light); font-size: 14px;">Tanggal</span>
                        <span style="color: var(--text); text-align: right;">${formatDate(t.tanggal_mulai)}</span>
                    </div>
                    
                    <div style="display: flex; justify-content: space-between; align-items: center; padding: 12px 0; border-bottom: 1px solid var(--border); width: 100%;">
                        <span style="color: var(--text-light); font-size: 14px;">Dompet</span>
                        <span style="color: var(--text); font-weight: 600; text-align: right;">${t.dompet}</span>
                    </div>
                    
                    ${t.catatan ? `
                    <div style="padding: 12px 0; width: 100%;">
                        <span style="color: var(--text-light); font-size: 14px; display: block; margin-bottom: 6px; font-weight: 500;">Catatan</span>
                        <span style="font-style: italic; color: var(--text-light); font-size: 13px; display: block; line-height: 1.5;">${t.catatan}</span>
                    </div>
                    ` : ''}
                </div>
                
                ${actionsHtml}
            </div>
        `;
    }).join('');

    const backBtn = document.getElementById('btn-back-categories');
    if (backBtn) backBtn.addEventListener('click', backToTabunganCategories);
}

function backToTabunganCategories() {
    const tabunganList = document.getElementById('tabungan-list');
    const tabunganCategories = document.getElementById('tabungan-categories');
    if (tabunganList) {
        tabunganList.classList.add('hidden');
        tabunganList.innerHTML = '';
    }
    if (tabunganCategories) tabunganCategories.classList.remove('hidden');
    loadTabunganScreen();
}

async function renderTabunganList(tabungan) {
    const list = document.getElementById('tabungan-list');
    if (!list) return;

    if (tabungan.length === 0) {
        list.innerHTML = '<p style="color: var(--text-light); text-align: center; padding: 40px;">Belum ada tabungan</p>';
        return;
    }

    const user = await getCurrentUser();
    const canEdit = user && user.role === 'admin';

    list.innerHTML = tabungan.map(t => {
        const isEmas = (t.satuan || '') === 'gram';
        const itemSaldo = isEmas ? parseFloat(t.jumlah) : (parseFloat(t.nominal) * parseFloat(t.jumlah));
        const saldoDisplay = isEmas 
            ? `${itemSaldo.toLocaleString('id-ID', {minimumFractionDigits: 2, maximumFractionDigits: 4})} gram` 
            : formatCurrency(itemSaldo);
        const dompetLabel = t.dompet ? ` | Dompet: ${t.dompet}` : '';
        const actionsHtml = canEdit ? `
            <div class="tabungan-actions">
                <button class="btn btn-sm btn-primary withdraw-tabungan-btn" data-id="${t.id}"><i class="fas fa-hand-holding-usd"></i> Tarik</button>
            </div>
        ` : '';

        return `
            <div class="tabungan-item" data-id="${t.id}">
                <div class="tabungan-header">
                    <h3>${t.nama}</h3>
                </div>
                <div class="tabungan-details">
                    <span>Saldo: ${saldoDisplay}</span>
                </div>
                <div class="tabungan-details">
                    <span>Mulai: ${formatDate(t.tanggal_mulai)}${dompetLabel}</span>
                </div>
                ${actionsHtml}
            </div>
        `;
    }).join('');
}

async function updateKategoriOptions(tipe, selectedValue = '') {
    const kategoriSelect = document.getElementById('transaksi-kategori');
    const allKategori = await getKategori();
    const kategori = allKategori.filter(k => k.tipe === tipe);
    kategoriSelect.innerHTML = '<option value="">Pilih Kategori</option>' +
        kategori.map(k => `<option value="${k.nama}" ${k.nama === selectedValue ? 'selected' : ''}>${k.nama}</option>`).join('');

    // Show/hide inline add button for admin
    const user = await getCurrentUser();
    const inlineBtn = document.getElementById('btn-tambah-kategori-inline');
    if (inlineBtn) {
        if (user && user.role === 'admin') {
            inlineBtn.classList.remove('hidden');
            inlineBtn.onclick = () => openKategoriMasterModal(tipe);
        } else {
            inlineBtn.classList.add('hidden');
            inlineBtn.onclick = null;
        }
    }

    // Hide fee fields by default
    const parkirGroup = document.getElementById('biaya-parkir-group');
    const adminGroup = document.getElementById('biaya-admin-group');
    if (parkirGroup) parkirGroup.classList.add('hidden');
    if (adminGroup) adminGroup.classList.add('hidden');
}

function updateBiayaFieldsVisibility() {
    const kategoriEl = document.getElementById('transaksi-kategori');
    const dompetEl = document.getElementById('transaksi-dompet');
    if (!kategoriEl || !dompetEl) return;

    const kategori = kategoriEl.value;
    const dompet = dompetEl.value;

    const parkirGroup = document.getElementById('biaya-parkir-group');
    const adminGroup = document.getElementById('biaya-admin-group');
    if (!parkirGroup || !adminGroup) return;

    // Only show fee fields if category is "Pindah Dompet"
    if (kategori === 'Pindah Dompet' && dompet) {
        if (dompet === 'CASH') {
            parkirGroup.classList.remove('hidden');
            adminGroup.classList.add('hidden');
        } else if (['DANA', 'BCA', 'BSI', 'JAGO'].includes(dompet)) {
            adminGroup.classList.remove('hidden');
            parkirGroup.classList.add('hidden');
        } else {
            parkirGroup.classList.add('hidden');
            adminGroup.classList.add('hidden');
        }
    } else {
        parkirGroup.classList.add('hidden');
        adminGroup.classList.add('hidden');
    }
}

function openTransaksiModal(tipe = 'masuk') {
    console.log('[openTransaksiModal] Called with tipe:', tipe);
    (async () => {
        try {
            const user = await getCurrentUser();
            console.log('[openTransaksiModal] User:', user);
            if (user && user.readOnly) {
                console.log('[openTransaksiModal] User is readOnly, returning');
                return;
            }

            const transaksiModal = document.getElementById('transaksi-modal');
            const modalTitle = document.getElementById('modal-title');
            const transaksiTipe = document.getElementById('transaksi-tipe');
            if (transaksiModal) transaksiModal.classList.remove('hidden');
            if (modalTitle) modalTitle.textContent = 'Tambah Transaksi';
            if (transaksiTipe) transaksiTipe.value = tipe;

            // Set toggle buttons
            document.querySelectorAll('.toggle-btn').forEach(btn => {
                btn.classList.toggle('active', btn.dataset.value === tipe);
            });

            // Populate dompet dropdown
            const dompetSelect = document.getElementById('transaksi-dompet');
            if (dompetSelect) {
                dompetSelect.innerHTML = '<option value="">Pilih Dompet</option>' +
                    DOMPET.map(d => `<option value="${d}">${d}</option>`).join('');
            }

            // Populate kategori dropdown based on tipe
            await updateKategoriOptions(tipe);

            // Set default date to today
            const tanggalInput = document.getElementById('transaksi-tanggal');
            if (tanggalInput) tanggalInput.value = getLocalDateString();

            // Reset form
            const transaksiForm = document.getElementById('transaksi-form');
            if (transaksiForm) transaksiForm.reset();
            if (transaksiTipe) transaksiTipe.value = tipe;
            if (tanggalInput) tanggalInput.value = getLocalDateString();
        } catch (err) {
            console.error('[openTransaksiModal] Error:', err);
        }
    })();
}

// ...

async function editTransaksi(id) {
    const user = await getCurrentUser();
    const transaksiList = await getTransaksi(user.id);
    const transaksi = transaksiList.find(t => t.id === id);
    
    if (!transaksi) return;
    
    editingTransaksiId = id;
    document.getElementById('transaksi-modal').classList.remove('hidden');
    document.getElementById('modal-title').textContent = 'Edit Transaksi';
    
    // Set form values
    document.getElementById('transaksi-tipe').value = transaksi.tipe;
    document.querySelectorAll('.toggle-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.value === transaksi.tipe);
    });
    
    document.getElementById('transaksi-nominal').value = transaksi.nominal;
    document.getElementById('transaksi-dompet').innerHTML = '<option value="">Pilih Dompet</option>' + 
        DOMPET.map(d => `<option value="${d}" ${d === transaksi.dompet ? 'selected' : ''}>${d}</option>`).join('');
    
    await updateKategoriOptions(transaksi.tipe, transaksi.kategori);
    
    document.getElementById('transaksi-tanggal').value = transaksi.tanggal;
    document.getElementById('transaksi-catatan').value = transaksi.catatan || '';
    document.getElementById('transaksi-biaya-parkir').value = transaksi.biaya_parkir || 0;
    document.getElementById('transaksi-biaya-admin').value = transaksi.biaya_admin || 0;
    
    // Update fee fields visibility
    updateBiayaFieldsVisibility();
}

// Budget Modal
async function openBudgetModal() {
    const user = await getCurrentUser();
    if (user && user.readOnly) return;

    document.getElementById('budget-modal').classList.remove('hidden');
    document.getElementById('budget-form').reset();

    const allKategori = await getKategori();
    const kategoriSelect = document.getElementById('budget-kategori');
    kategoriSelect.innerHTML = '<option value="">Pilih Kategori</option>' +
        allKategori.filter(k => k.tipe === 'keluar').map(k => `<option value="${k.nama}">${k.nama}</option>`).join('');
}

function closeTransaksiModal() {
    document.getElementById('transaksi-modal').classList.add('hidden');
    editingTransaksiId = null;
}

function closeBudgetModal() {
    document.getElementById('budget-modal').classList.add('hidden');
    editingBudgetId = null;
    document.getElementById('budget-modal').querySelector('h2').textContent = 'Set Budget';
}

// Kategori Master Modal
async function openKategoriMasterModal(defaultTipe = null) {
    const user = await getCurrentUser();
    if (!user || user.role !== 'admin') return;

    document.getElementById('kategori-master-modal').classList.remove('hidden');
    document.getElementById('kategori-master-form').reset();
    if (defaultTipe) {
        document.getElementById('kategori-master-tipe').value = defaultTipe;
    }
    await renderKategoriMasterList();
}

function closeKategoriMasterModal() {
    document.getElementById('kategori-master-modal').classList.add('hidden');
}

async function renderKategoriMasterList() {
    const list = document.getElementById('kategori-master-list');
    try {
        const kategori = await getKategori();
        const masuk = kategori.filter(k => k.tipe === 'masuk');
        const keluar = kategori.filter(k => k.tipe === 'keluar');

        const renderSection = (title, items) => `
            <div style="margin-bottom: 16px;">
                <h4 style="margin: 0 0 8px 0; color: var(--primary); font-size: 14px;">${title}</h4>
                ${items.length === 0 ? '<p style="color: var(--text-light); font-size: 13px;">Belum ada kategori</p>' :
                    items.map(k => `
                    <div class="transaction-item" style="padding: 10px 12px;">
                        <div class="transaction-info">
                            <h4 style="margin: 0;">${k.nama}</h4>
                        </div>
                        <button class="tx-menu-btn" onclick="handleDeleteKategori('${k.id}')" title="Hapus">
                            <i class="fas fa-trash-alt" style="color: #ef4444;"></i>
                        </button>
                    </div>
                `).join('')}
            </div>
        `;

        list.innerHTML = renderSection('Pemasukan', masuk) + renderSection('Pengeluaran', keluar);
    } catch (err) {
        console.error('Error rendering kategori list:', err);
        list.innerHTML = '<p style="color: #ef4444; text-align: center;">Gagal memuat data kategori</p>';
    }
}

async function handleDeleteKategori(id) {
    const result = await Swal.fire({
        title: 'Hapus Kategori',
        text: 'Apakah Anda yakin ingin menghapus kategori ini?',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonText: 'Ya, Hapus',
        cancelButtonText: 'Batal',
        confirmButtonColor: '#ef4444',
        cancelButtonColor: '#6b7280'
    });
    if (!result.isConfirmed) return;

    // Show loading spinner
    Swal.fire({
        title: 'Memproses...',
        text: 'Mohon tunggu sebentar',
        allowOutsideClick: false,
        didOpen: () => {
            Swal.showLoading();
        }
    });

    try {
        await deleteKategori(id);
        Swal.close();
        Swal.fire({
            icon: 'success',
            title: 'Berhasil',
            text: 'Kategori berhasil dihapus',
            confirmButtonText: 'OK',
            allowOutsideClick: false
        });
        await renderKategoriMasterList();
        // Refresh screens that depend on kategori
        _kategoriCache = null;
        if (typeof loadTransaksiScreen === 'function') await loadTransaksiScreen();
        if (typeof loadPlanningScreen === 'function') await loadPlanningScreen();
    } catch (err) {
        Swal.close();
        Swal.fire({
            icon: 'error',
            title: 'Gagal',
            text: err.message || 'Gagal menghapus kategori',
            confirmButtonText: 'OK',
            allowOutsideClick: false
        });
    }
}

// Tabungan Modal — step 1: pilih tipe (Emas / Non-Emas)
async function openTabunganModal() {
    const user = await getCurrentUser();
    if (user && user.readOnly) return;

    // Tampilkan modal pilih tipe dulu
    document.getElementById('tabungan-tipe-modal').classList.remove('hidden');
}

function closeTabunganTipeModal() {
    document.getElementById('tabungan-tipe-modal').classList.add('hidden');
}

// Buka form tabungan sesuai tipe yang dipilih
function openTabunganFormModal(isEmas) {
    closeTabunganTipeModal();

    // Reset form
    const tabunganForm = document.getElementById('tabungan-form');
    const tabunganTanggal = document.getElementById('tabungan-tanggal');
    if (tabunganForm) tabunganForm.reset();
    if (tabunganTanggal) tabunganTanggal.value = getLocalDateString();
    const tabunganModalTitle = document.getElementById('tabungan-modal-title');
    if (tabunganModalTitle) tabunganModalTitle.textContent = isEmas ? 'Tambah Tabungan Emas' : 'Tambah Tabungan';

    const lockGroup = document.getElementById('kategori-lock-group');
    const selectGroup = document.getElementById('kategori-select-group');
    const satuanInput = document.getElementById('tabungan-satuan');
    const satuanDisplayInput = document.getElementById('tabungan-satuan-display-input');
    const jumlahSatuanDisplay = document.getElementById('jumlah-satuan-display');
    const jumlahInput = document.getElementById('tabungan-jumlah');
    const jumlahHint = document.getElementById('jumlah-hint');
    const jumlahHelp = document.getElementById('jumlah-help');

    if (isEmas) {
        // Mode Emas: kategori terkunci, satuan gram, jumlah manual input
        lockGroup.classList.remove('hidden');
        selectGroup.classList.add('hidden');
        document.getElementById('tabungan-kategori').value = 'Tabungan Emas';
        document.getElementById('tabungan-kategori-display').value = 'Tabungan Emas';
        satuanInput.value = 'gram';
        satuanDisplayInput.value = 'gram';
        jumlahSatuanDisplay.textContent = 'gram';
        
        // Jumlah: manual input (berapa gram)
        jumlahInput.value = 1;
        jumlahInput.readOnly = false;
        jumlahInput.classList.remove('form-input-locked');
        jumlahHint.textContent = '(berapa gram)';
        jumlahHelp.textContent = 'Contoh: 2.5 untuk 2.5 gram';
    } else {
        // Mode Non-Emas: kategori dropdown (tanpa Emas), satuan rupiah, jumlah locked = 1
        lockGroup.classList.add('hidden');
        selectGroup.classList.remove('hidden');
        document.getElementById('tabungan-kategori-select').value = '';
        satuanInput.value = 'rupiah';
        satuanDisplayInput.value = 'Rp';
        jumlahSatuanDisplay.textContent = 'x';
        
        // Jumlah: locked = 1 (karena nominal sudah mewakili total)
        jumlahInput.value = 1;
        jumlahInput.readOnly = true;
        jumlahInput.classList.add('form-input-locked');
        jumlahHint.textContent = '(otomatis 1x)';
        jumlahHelp.textContent = 'Untuk non-emas, jumlah selalu 1x karena nominal sudah mewakili total tabungan';
    }

    // Reset nominal
    document.getElementById('tabungan-nominal').value = 0;

    // Simpan flag tipe di hidden field
    document.getElementById('tabungan-satuan').value = isEmas ? 'gram' : 'rupiah';

    document.getElementById('tabungan-modal').classList.remove('hidden');
}

function closeTabunganModal() {
    document.getElementById('tabungan-modal').classList.add('hidden');
}

async function openUpdateSaldoModal(id) {
    const user = await getCurrentUser();
    if (user && user.readOnly) return;

    document.getElementById('update-saldo-modal').classList.remove('hidden');
    document.getElementById('update-tabungan-id').value = id;
    document.getElementById('update-saldo-amount').value = '';
}

function closeUpdateSaldoModal() {
    document.getElementById('update-saldo-modal').classList.add('hidden');
}

function openSetPasswordModal() {
    document.getElementById('set-password-modal').classList.remove('hidden');
    document.getElementById('set-password-form').reset();
}

function closeSetPasswordModal() {
    document.getElementById('set-password-modal').classList.add('hidden');
}

async function changePassword(oldPassword, newPassword) {
    const user = await getCurrentUser();
    if (!user) {
        return { success: false, message: 'User tidak ditemukan' };
    }

    // Check if using Supabase
    const supabase = getSupabase();
    const usingSupabase = supabase && typeof useSupabase === 'function' && useSupabase();

    if (usingSupabase) {
        // Verify old password from Supabase
        const { data: userData, error } = await supabase
            .from('users')
            .select('password')
            .eq('username', user.username)
            .single();

        if (error || !userData) {
            console.error('Error fetching user from Supabase:', error);
            return { success: false, message: 'User tidak ditemukan' };
        }

        if (userData.password !== oldPassword) {
            return { success: false, message: 'Password lama salah' };
        }

        // Update password in Supabase
        const { error: updateError } = await supabase
            .from('users')
            .update({ password: newPassword })
            .eq('username', user.username);

        if (updateError) {
            console.error('Error updating password in Supabase:', updateError);
            return { success: false, message: 'Gagal mengubah password' };
        }
    } else {
        // Fallback to local USERS object
        const userKey = Object.keys(USERS).find(key => USERS[key].username === user.username);
        if (!userKey) {
            return { success: false, message: 'User tidak ditemukan' };
        }

        if (USERS[userKey].password !== oldPassword) {
            return { success: false, message: 'Password lama salah' };
        }

        // Update password in memory
        USERS[userKey].password = newPassword;
    }

    // Update current user session
    user.password = newPassword;
    localStorage.setItem('ryufm_current_user', JSON.stringify(user));

    return { success: true };
}

async function openWithdrawTabunganModal(id) {
    console.log('[openWithdrawTabunganModal] Opening modal for tabungan id:', id);
    const tabungan = await getTabungan();
    console.log('[openWithdrawTabunganModal] Tabungan data:', tabungan);
    const selectedTabungan = tabungan.find(t => t.id === id);
    if (!selectedTabungan) {
        console.error('[openWithdrawTabunganModal] Tabungan not found with id:', id);
        return;
    }

    const isEmas = (selectedTabungan.satuan || '') === 'gram';
    const nominalTarik = isEmas ? parseFloat(selectedTabungan.jumlah) : (parseFloat(selectedTabungan.nominal) * parseFloat(selectedTabungan.jumlah));

    document.getElementById('withdraw-tabungan-nama').value = selectedTabungan.nama;
    document.getElementById('withdraw-tabungan-nominal').value = isEmas ? `${nominalTarik} gram` : nominalTarik.toLocaleString('id-ID');

    // Populate dompet options from DOMPET constant
    const dompetSelect = document.getElementById('withdraw-tabungan-dompet');
    dompetSelect.innerHTML = '<option value="">Pilih Dompet</option>';
    if (typeof DOMPET !== 'undefined') {
        DOMPET.forEach(dompet => {
            const option = document.createElement('option');
            option.value = dompet;
            option.textContent = dompet;
            dompetSelect.appendChild(option);
        });
    }

    document.getElementById('withdraw-tabungan-dompet').value = '';
    document.getElementById('withdraw-tabungan-modal').dataset.tabunganId = id;
    document.getElementById('withdraw-tabungan-modal').classList.remove('hidden');
    console.log('[openWithdrawTabunganModal] Modal opened');
}

window.openWithdrawTabunganModal = openWithdrawTabunganModal;

// Custom Confirm Modal
let confirmCallback = null;

function showConfirmModal(title, text, onConfirm) {
    confirmCallback = onConfirm;
    document.getElementById('confirm-title').textContent = title;
    document.getElementById('confirm-text').textContent = text;
    document.getElementById('confirm-modal').classList.remove('hidden');
}

function closeConfirmModal() {
    document.getElementById('confirm-modal').classList.add('hidden');
    confirmCallback = null;
}

// Action Modal
function openActionModal() {
    document.getElementById('action-modal').classList.remove('hidden');
}

function closeActionModal() {
    document.getElementById('action-modal').classList.add('hidden');
}

// Pindah Dompet Modal
function openPindahDompetModal() {
    const dariSelect = document.getElementById('pindah-dari');
    const keSelect = document.getElementById('pindah-ke');
    dariSelect.innerHTML = '<option value="">Pilih Dompet Asal</option>' +
        DOMPET.map(d => `<option value="${d}">${d}</option>`).join('');
    keSelect.innerHTML = '<option value="">Pilih Dompet Tujuan</option>' +
        DOMPET.map(d => `<option value="${d}">${d}</option>`).join('');
    document.getElementById('pindah-dompet-form').reset();
    document.getElementById('pindah-dompet-modal').classList.remove('hidden');
    
    // Hide fee fields initially
    document.getElementById('pindah-biaya-parkir-group').classList.add('hidden');
    document.getElementById('pindah-biaya-admin-group').classList.add('hidden');
}

function updatePindahBiayaFieldsVisibility() {
    const ke = document.getElementById('pindah-ke').value;
    
    const parkirGroup = document.getElementById('pindah-biaya-parkir-group');
    const adminGroup = document.getElementById('pindah-biaya-admin-group');
    
    if (ke === 'CASH') {
        parkirGroup.classList.remove('hidden');
        adminGroup.classList.add('hidden');
    } else if (['DANA', 'BCA', 'BSI', 'JAGO'].includes(ke)) {
        adminGroup.classList.remove('hidden');
        parkirGroup.classList.add('hidden');
    } else {
        parkirGroup.classList.add('hidden');
        adminGroup.classList.add('hidden');
    }
}

function closePindahDompetModal() {
    document.getElementById('pindah-dompet-modal').classList.add('hidden');
}

// Toast Notification
function showToast(message, type = 'success', persistent = false) {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = 'toast ' + type + (persistent ? ' persistent' : '');

    const msgSpan = document.createElement('span');
    msgSpan.textContent = message;
    toast.appendChild(msgSpan);

    const closeBtn = document.createElement('button');
    closeBtn.className = 'toast-close';
    closeBtn.innerHTML = '&times;';
    closeBtn.addEventListener('click', () => {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
    });
    toast.appendChild(closeBtn);

    container.appendChild(toast);

    if (!persistent) {
        setTimeout(() => {
            if (toast.parentNode) toast.parentNode.removeChild(toast);
        }, 3000);
    }
}

// Event Listeners
document.addEventListener('DOMContentLoaded', () => {
    // Initialize theme
    initTheme();

    // Theme toggle buttons
    const lightModeBtn = document.getElementById('light-mode-btn');
    const darkModeBtn = document.getElementById('dark-mode-btn');

    if (lightModeBtn) {
        lightModeBtn.addEventListener('click', () => toggleTheme('light'));
    }
    if (darkModeBtn) {
        darkModeBtn.addEventListener('click', () => toggleTheme('dark'));
    }

    // Login background slider - cycle every 5 seconds
    const bgSlides = document.querySelectorAll('.login-bg-slide');
    if (bgSlides.length > 1) {
        let currentSlide = 0;
        setInterval(() => {
            bgSlides[currentSlide].classList.remove('active');
            currentSlide = (currentSlide + 1) % bgSlides.length;
            bgSlides[currentSlide].classList.add('active');
        }, 5000);
    }

    // Populate budget-year dropdown dynamically (current year ± 5)
    const yearSelect = document.getElementById('budget-year');
    const currentYear = new Date().getFullYear();
    for (let y = currentYear - 5; y <= currentYear + 5; y++) {
        const opt = document.createElement('option');
        opt.value = y;
        opt.textContent = y;
        yearSelect.appendChild(opt);
    }
    // Set default month/year to current
    document.getElementById('budget-month').value = new Date().getMonth() + 1;
    yearSelect.value = currentYear;

    // Navigation
    document.querySelectorAll('.nav-item, .sidebar-nav-item').forEach(item => {
        item.addEventListener('click', async () => {
            const screen = item.dataset.screen;
            if (screen === 'tabungan') {
                const allowed = await checkTabunganAccess();
                if (!allowed) return;
            }
            navigateTo(screen);
        });
    });

    // Profile navigation triggers
    const profileTrigger = document.getElementById('profile-trigger');
    if (profileTrigger) {
        profileTrigger.addEventListener('click', () => navigateTo('profile'));
    }
    document.querySelectorAll('.profile-nav-btn').forEach(btn => {
        btn.addEventListener('click', () => navigateTo('profile'));
    });
    
    // Populate dashboard year dropdowns
    const dashCurrentYear = new Date().getFullYear();
    ['tren-year', 'rencana-year', 'kategori-year'].forEach(id => {
        const sel = document.getElementById(id);
        for (let y = dashCurrentYear - 5; y <= dashCurrentYear + 5; y++) {
            const opt = document.createElement('option');
            opt.value = y;
            opt.textContent = y;
            sel.appendChild(opt);
        }
        sel.value = dashCurrentYear;
    });

    // Set default dashboard month filters
    const currentMonth = new Date().getMonth() + 1;
    document.getElementById('tren-month').value = currentMonth;
    document.getElementById('rencana-month').value = currentMonth;
    document.getElementById('kategori-month').value = currentMonth;

    // Dashboard button switching
    document.querySelectorAll('.dash-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.dash-btn').forEach(b => b.classList.remove('active'));
            document.querySelectorAll('.dashboard-panel').forEach(p => p.classList.remove('active'));
            btn.classList.add('active');
            document.getElementById('dash-' + btn.dataset.dash).classList.add('active');
            // Lazy render chart for this panel
            const dash = btn.dataset.dash;
            setTimeout(() => {
                if (dash === 'tren') renderTrenChart();
                else if (dash === 'rencana') renderRencanaVsAktual();
                else if (dash === 'kategori') renderKategoriChart();
            }, 50);
        });
    });

    // Dashboard filter change handlers
    document.getElementById('tren-month').addEventListener('change', renderTrenChart);
    document.getElementById('tren-year').addEventListener('change', renderTrenChart);
    document.getElementById('rencana-month').addEventListener('change', renderRencanaVsAktual);
    document.getElementById('rencana-year').addEventListener('change', renderRencanaVsAktual);
    document.getElementById('kategori-month').addEventListener('change', renderKategoriChart);
    document.getElementById('kategori-year').addEventListener('change', renderKategoriChart);

    // Kategori toggle buttons
    document.querySelectorAll('.kategori-type-toggle .toggle-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.kategori-type-toggle .toggle-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            const tipeInput = document.querySelector('input[name="kategori-tipe"]');
            if (tipeInput) tipeInput.value = btn.dataset.value;
            renderKategoriChart();
        });
    });

    // Transaksi FAB
    document.getElementById('add-transaksi-btn').addEventListener('click', openActionModal);

    // Action modal buttons
    document.getElementById('logout-btn-profile').addEventListener('click', logout);
    document.getElementById('set-password-btn').addEventListener('click', openSetPasswordModal);
    document.getElementById('manage-kategori-btn').addEventListener('click', openKategoriMasterModal);
    document.getElementById('close-kategori-master-modal').addEventListener('click', closeKategoriMasterModal);

    // Kategori master form submit
    document.getElementById('kategori-master-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const nama = document.getElementById('kategori-master-nama').value.trim();
        const tipe = document.getElementById('kategori-master-tipe').value;

        if (!nama) {
            Swal.fire({
                icon: 'warning',
                title: 'Perhatian',
                text: 'Nama kategori tidak boleh kosong',
                confirmButtonText: 'OK',
                allowOutsideClick: false
            });
            return;
        }

        // Show loading spinner
        Swal.fire({
            title: 'Memproses...',
            text: 'Mohon tunggu sebentar',
            allowOutsideClick: false,
            didOpen: () => {
                Swal.showLoading();
            }
        });

        try {
            await addKategori(nama, tipe);
            Swal.close();
            Swal.fire({
                icon: 'success',
                title: 'Berhasil',
                text: 'Kategori berhasil ditambahkan',
                confirmButtonText: 'OK',
                allowOutsideClick: false
            });
            document.getElementById('kategori-master-form').reset();
            await renderKategoriMasterList();
            // Refresh dependent screens
            _kategoriCache = null;
            if (typeof loadTransaksiScreen === 'function') await loadTransaksiScreen();
            if (typeof loadPlanningScreen === 'function') await loadPlanningScreen();
            // Refresh transaksi modal dropdown if open
            const transaksiModal = document.getElementById('transaksi-modal');
            if (transaksiModal && !transaksiModal.classList.contains('hidden')) {
                const currentTipe = document.getElementById('transaksi-tipe').value;
                await updateKategoriOptions(currentTipe);
            }
        } catch (err) {
            Swal.close();
            Swal.fire({
                icon: 'error',
                title: 'Gagal',
                text: err.message || 'Gagal menambahkan kategori',
                confirmButtonText: 'OK',
                allowOutsideClick: false
            });
        }
    });

    document.getElementById('btn-action-transaksi').addEventListener('click', () => {
        closeActionModal();
        openTransaksiModal('keluar');
    });
    document.getElementById('btn-action-pindah').addEventListener('click', () => {
        closeActionModal();
        openPindahDompetModal();
    });

    // Pindah dompet modal close
    document.getElementById('close-pindah-dompet-modal').addEventListener('click', closePindahDompetModal);
    
    // Pindah dompet "Ke" change listener for dynamic fee fields
    document.getElementById('pindah-ke').addEventListener('change', updatePindahBiayaFieldsVisibility);

    // Toggle buttons
    document.querySelectorAll('.toggle-btn').forEach(btn => {
        btn.addEventListener('click', async () => {
            document.querySelectorAll('.toggle-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            document.getElementById('transaksi-tipe').value = btn.dataset.value;
            await updateKategoriOptions(btn.dataset.value);
        });
    });
    
    // Kategori and dompet change listeners for dynamic fee fields
    document.getElementById('transaksi-kategori').addEventListener('change', updateBiayaFieldsVisibility);
    document.getElementById('transaksi-dompet').addEventListener('change', updateBiayaFieldsVisibility);
    
    // Modal close buttons
    document.getElementById('close-modal').addEventListener('click', closeTransaksiModal);
    document.getElementById('close-budget-modal').addEventListener('click', closeBudgetModal);
    document.getElementById('close-tabungan-modal').addEventListener('click', closeTabunganModal);
    document.getElementById('close-update-saldo-modal').addEventListener('click', closeUpdateSaldoModal);
    document.getElementById('close-set-password-modal').addEventListener('click', closeSetPasswordModal);
    
    // Close modals on backdrop click
    document.querySelectorAll('.modal').forEach(modal => {
        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                modal.classList.add('hidden');
            }
        });
    });

    // Pindah dompet form submit
    document.getElementById('pindah-dompet-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const user = await getCurrentUser();
        if (!user) {
            Swal.fire({
                icon: 'warning',
                title: 'Session Habis',
                text: 'Session habis, silakan login ulang',
                confirmButtonText: 'OK',
                allowOutsideClick: false
            });
            return;
        }

        const nominal = parseFloat(document.getElementById('pindah-nominal').value);
        const dari = document.getElementById('pindah-dari').value;
        const ke = document.getElementById('pindah-ke').value;

        // Get the appropriate fee based on destination
        let biaya = 0;
        let biayaLabel = '';
        if (ke === 'CASH') {
            biaya = parseFloat(document.getElementById('pindah-biaya-parkir').value) || 0;
            biayaLabel = 'Biaya parkir';
        } else if (['DANA', 'BCA', 'BSI', 'JAGO'].includes(ke)) {
            biaya = parseFloat(document.getElementById('pindah-biaya-admin').value) || 0;
            biayaLabel = 'Biaya admin';
        }

        if (dari === ke) {
            Swal.fire({
                icon: 'warning',
                title: 'Perhatian',
                text: 'Dompet asal dan tujuan tidak boleh sama',
                confirmButtonText: 'OK',
                allowOutsideClick: false
            });
            return;
        }

        // Validate saldo cukup
        const cukup = await cekSaldoCukup(dari, nominal + biaya);
        if (!cukup) {
            Swal.fire({
                icon: 'error',
                title: 'Saldo Tidak Cukup',
                text: 'Saldo ' + dari + ' tidak cukup untuk pindah dompet ini',
                confirmButtonText: 'OK',
                allowOutsideClick: false
            });
            return;
        }

        const tanggal = getLocalDateString();

        // Show loading spinner
        Swal.fire({
            title: 'Memproses...',
            text: 'Mohon tunggu sebentar',
            allowOutsideClick: false,
            didOpen: () => {
                Swal.showLoading();
            }
        });

        try {
            // Create keluar transaction from source
            await addTransaksi({
                user: user.id,
                tipe: 'keluar',
                nominal: nominal + biaya,
                dompet: dari,
                kategori: 'Pindah Dompet',
                tanggal: tanggal,
                catatan: `Ke: ${ke}${biaya > 0 ? ` (${biayaLabel}: ${formatCurrency(biaya)})` : ''}`
            });

            // Create masuk transaction to destination
            await addTransaksi({
                user: user.id,
                tipe: 'masuk',
                nominal: nominal,
                dompet: ke,
                kategori: 'Pindah Dompet',
                tanggal: tanggal,
                catatan: `Dari: ${dari}${biaya > 0 ? ` (${biayaLabel}: ${formatCurrency(biaya)})` : ''}`
            });

            Swal.close();
            Swal.fire({
                icon: 'success',
                title: 'Berhasil',
                text: 'Pindah dompet berhasil',
                confirmButtonText: 'OK',
                allowOutsideClick: false
            });
            closePindahDompetModal();
            await loadHomeScreen();
            await loadTransaksiScreen();
        } catch (error) {
            console.error('[Pindah Dompet] Error:', error);
            Swal.close();
            Swal.fire({
                icon: 'error',
                title: 'Gagal',
                text: 'Gagal pindah dompet: ' + error.message,
                confirmButtonText: 'OK',
                allowOutsideClick: false
            });
        }
    });

    // Confirm modal buttons
    document.getElementById('confirm-yes').addEventListener('click', async () => {
        if (confirmCallback) {
            await confirmCallback();
        }
        closeConfirmModal();
    });
    document.getElementById('confirm-no').addEventListener('click', closeConfirmModal);

    // Close dropdowns on outside click
    document.addEventListener('click', closeAllDropdowns);
    
    // Transaksi form submit
    document.getElementById('transaksi-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        console.log('[Submit] Transaksi form submitted');

        try {
            const user = await getCurrentUser();
            console.log('[Submit] Current user:', user);

            if (!user) {
                Swal.fire({
                    icon: 'warning',
                    title: 'Session Habis',
                    text: 'Session habis, silakan login ulang',
                    confirmButtonText: 'OK',
                    allowOutsideClick: false
                });
                return;
            }

            const transaksiData = {
                user: user.id,
                tipe: document.getElementById('transaksi-tipe').value,
                nominal: parseFloat(document.getElementById('transaksi-nominal').value),
                dompet: document.getElementById('transaksi-dompet').value,
                kategori: document.getElementById('transaksi-kategori').value,
                tanggal: document.getElementById('transaksi-tanggal').value,
                catatan: document.getElementById('transaksi-catatan').value,
                biaya_parkir: parseFloat(document.getElementById('transaksi-biaya-parkir').value) || 0,
                biaya_admin: parseFloat(document.getElementById('transaksi-biaya-admin').value) || 0
            };
            console.log('[Submit] Transaksi data:', transaksiData);

            // Validate saldo cukup for keluar transactions
            if (transaksiData.tipe === 'keluar') {
                const cukup = await cekSaldoCukup(transaksiData.dompet, transaksiData.nominal);
                if (!cukup) {
                    Swal.fire({
                        icon: 'error',
                        title: 'Saldo Tidak Cukup',
                        text: 'Saldo ' + transaksiData.dompet + ' tidak cukup untuk transaksi ini',
                        confirmButtonText: 'OK',
                        allowOutsideClick: false
                    });
                    return;
                }
            }

            // Show loading spinner
            Swal.fire({
                title: 'Memproses...',
                text: 'Mohon tunggu sebentar',
                allowOutsideClick: false,
                didOpen: () => {
                    Swal.showLoading();
                }
            });

            if (editingTransaksiId) {
                await updateTransaksi(editingTransaksiId, transaksiData);
                Swal.close();
                Swal.fire({
                    icon: 'success',
                    title: 'Berhasil',
                    text: 'Transaksi berhasil diupdate',
                    confirmButtonText: 'OK',
                    allowOutsideClick: false
                });
            } else {
                await addTransaksi(transaksiData);
                Swal.close();
                Swal.fire({
                    icon: 'success',
                    title: 'Berhasil',
                    text: 'Transaksi berhasil disimpan',
                    confirmButtonText: 'OK',
                    allowOutsideClick: false
                });
            }

            closeTransaksiModal();
            await loadHomeScreen();
            await loadTransaksiScreen();
            console.log('[Submit] Transaksi saved successfully');
        } catch (error) {
            console.error('[Submit] Error saving transaksi:', error);
            Swal.close();
            Swal.fire({
                icon: 'error',
                title: 'Gagal Menyimpan',
                text: 'Gagal menyimpan: ' + error.message,
                confirmButtonText: 'OK',
                allowOutsideClick: false
            });
        }
    });
    
    // Budget form submit
    document.getElementById('budget-form').addEventListener('submit', async (e) => {
        e.preventDefault();

        const user = await getCurrentUser();
        const budgetData = {
            user: user.id,
            bulan: parseInt(document.getElementById('budget-month').value),
            tahun: parseInt(document.getElementById('budget-year').value),
            kategori: document.getElementById('budget-kategori').value,
            budget: parseFloat(document.getElementById('budget-amount').value)
        };

        console.log('[BudgetForm] Submitting:', budgetData);

        // Show loading spinner
        Swal.fire({
            title: 'Memproses...',
            text: 'Mohon tunggu sebentar',
            allowOutsideClick: false,
            didOpen: () => {
                Swal.showLoading();
            }
        });

        let result;
        try {
            if (editingBudgetId) {
                result = await updateBudget(editingBudgetId, budgetData);
            } else {
                result = await addBudget(budgetData);
            }
            console.log('[BudgetForm] Result:', result);

            if (result) {
                Swal.close();
                Swal.fire({
                    icon: 'success',
                    title: 'Berhasil',
                    text: editingBudgetId ? 'Budget berhasil diupdate' : 'Budget berhasil disimpan',
                    confirmButtonText: 'OK',
                    allowOutsideClick: false
                });
                closeBudgetModal();
                await loadPlanningScreen();
            } else {
                Swal.close();
                Swal.fire({
                    icon: 'error',
                    title: 'Gagal Menyimpan',
                    text: 'Gagal menyimpan budget. Mungkin budget untuk kategori ini sudah ada di bulan/tahun yang sama.',
                    confirmButtonText: 'OK',
                    allowOutsideClick: false
                });
            }
        } catch (error) {
            console.error('[BudgetForm] Error:', error);
            Swal.close();
            Swal.fire({
                icon: 'error',
                title: 'Gagal Menyimpan',
                text: 'Gagal menyimpan: ' + error.message,
                confirmButtonText: 'OK',
                allowOutsideClick: false
            });
        }
    });
    
    // Tabungan kategori change -> update satuan display
    document.getElementById('tabungan-kategori').addEventListener('change', (e) => {
        const isEmas = e.target.value === 'Tabungan Emas';
        document.getElementById('tabungan-satuan').value = isEmas ? 'gram' : 'rupiah';
    });

    // Tabungan form submit
    document.getElementById('tabungan-form').addEventListener('submit', async (e) => {
        e.preventDefault();

        console.log('[Tabungan Form] Submit triggered');

        const user = await getCurrentUser();
        console.log('[Tabungan Form] Current user:', user);

        const satuan = document.getElementById('tabungan-satuan').value; // 'gram' atau 'rupiah'
        const isEmas = satuan === 'gram';

        console.log('[Tabungan Form] Satuan:', satuan, 'isEmas:', isEmas);

        // Ambil kategori sesuai tipe
        let kategori;
        if (isEmas) {
            kategori = document.getElementById('tabungan-kategori').value; // 'Tabungan Emas'
        } else {
            kategori = document.getElementById('tabungan-kategori-select').value;
            if (!kategori) {
                showToast('Pilih kategori tabungan terlebih dahulu', 'error', true);
                return;
            }
        }

        const dompet = document.getElementById('tabungan-dompet').value;
        const nominalRaw = document.getElementById('tabungan-nominal').value;
        const jumlahRaw = document.getElementById('tabungan-jumlah').value;
        const nominal = parseFloat(nominalRaw) || 0;
        const jumlah = parseFloat(jumlahRaw) || 0;
        const tanggal = document.getElementById('tabungan-tanggal').value;
        const catatan = document.getElementById('tabungan-catatan').value;

        console.log('[Tabungan Form] Raw input values:', { 
            nominalRaw, 
            jumlahRaw,
            nominalParsed: nominal,
            jumlahParsed: jumlah
        });
        console.log('[Tabungan Form] Form values:', { kategori, dompet, nominal, jumlah, tanggal, catatan });

        // Validasi
        if (nominal <= 0) {
            showToast('Nominal harus lebih dari 0', 'error', true);
            return;
        }
        if (jumlah <= 0) {
            showToast('Jumlah harus lebih dari 0', 'error', true);
            return;
        }
        
        // Validasi nominal tidak terlalu besar (kemungkinan salah input)
        if (nominal > 100000000) {
            showToast('Nominal terlalu besar! Maksimal Rp 100 juta per satuan. Periksa kembali input Anda.', 'error', true);
            console.error('[Tabungan Form] Nominal terlalu besar:', nominal);
            return;
        }
        
        // Validasi total tidak terlalu besar
        const totalRupiah = nominal * jumlah;
        if (totalRupiah > 1000000000) {
            showToast('Total terlalu besar! Maksimal Rp 1 miliar per transaksi. Periksa kembali input Anda.', 'error', true);
            console.error('[Tabungan Form] Total terlalu besar:', totalRupiah);
            return;
        }

        // Nama otomatis dari kategori + tanggal
        const nama = `${kategori} - ${formatDate(tanggal)}`;

        console.log('[Tabungan Form] Generated nama:', nama);
        console.log('[Tabungan Form] Calculated totalRupiah:', totalRupiah);

        // Buat transaksi pengeluaran dari dompet
        // Untuk Emas: nominal tampil sebagai total rupiah (nominal × jumlah)
        // Untuk Non-Emas: nominal tampil sebagai nominal (karena jumlah biasanya 1)
        const transaksiData = {
            user: user.id,
            tipe: 'keluar',
            nominal: totalRupiah,  // Total rupiah yang keluar
            dompet: dompet,
            kategori: kategori,
            tanggal: tanggal,
            catatan: catatan ? catatan : `${nama}`
        };
        
        console.log('[Tabungan Form] Creating transaksi:', transaksiData);

        // Show loading spinner
        Swal.fire({
            title: 'Memproses...',
            text: 'Mohon tunggu sebentar',
            allowOutsideClick: false,
            didOpen: () => {
                Swal.showLoading();
            }
        });

        try {
            await addTransaksi(transaksiData);

            // Simpan data tabungan (1 record = 1 transaksi)
            const tabunganData = {
                nama: nama,
                kategori: kategori,
                satuan: satuan,
                nominal: nominal,
                jumlah: jumlah,
                dompet: dompet,
                catatan: catatan,
                pemilik: user.id,
                tanggalMulai: tanggal
            };

            console.log('[Tabungan Form] Saving tabungan:', tabunganData);
            const result = await addTabungan(tabunganData);
            console.log('[Tabungan Form] Save result:', result);

            if (result) {
                Swal.close();
                Swal.fire({
                    icon: 'success',
                    title: 'Berhasil',
                    text: `Tabungan berhasil ditambahkan. Total: ${isEmas ? jumlah + ' gram' : formatCurrency(totalRupiah)}`,
                    confirmButtonText: 'OK',
                    allowOutsideClick: false
                });
                closeTabunganModal();
                await loadTabunganScreen();
                await loadHomeScreen(); // Refresh home untuk update saldo
            } else {
                Swal.close();
                Swal.fire({
                    icon: 'error',
                    title: 'Gagal',
                    text: 'Gagal menyimpan tabungan. Cek console untuk detail.',
                    confirmButtonText: 'OK',
                    allowOutsideClick: false
                });
            }
        } catch (error) {
            console.error('[Tabungan Form] Error:', error);
            Swal.close();
            Swal.fire({
                icon: 'error',
                title: 'Gagal',
                text: 'Gagal menyimpan: ' + error.message,
                confirmButtonText: 'OK',
                allowOutsideClick: false
            });
        }
    });
    
    // Update saldo form submit
    document.getElementById('update-saldo-form').addEventListener('submit', async (e) => {
        e.preventDefault();

        const id = document.getElementById('update-tabungan-id').value;
        const amount = parseFloat(document.getElementById('update-saldo-amount').value);

        // Show loading spinner
        Swal.fire({
            title: 'Memproses...',
            text: 'Mohon tunggu sebentar',
            allowOutsideClick: false,
            didOpen: () => {
                Swal.showLoading();
            }
        });

        try {
            await updateTabunganSaldo(id, amount);
            Swal.close();
            Swal.fire({
                icon: 'success',
                title: 'Berhasil',
                text: 'Saldo berhasil diupdate',
                confirmButtonText: 'OK',
                allowOutsideClick: false
            });
            closeUpdateSaldoModal();
            await loadTabunganScreen();
        } catch (error) {
            console.error('[Update Saldo] Error:', error);
            Swal.close();
            Swal.fire({
                icon: 'error',
                title: 'Gagal',
                text: 'Gagal update saldo: ' + error.message,
                confirmButtonText: 'OK',
                allowOutsideClick: false
            });
        }
    });
    
    // Set password form submit
    document.getElementById('set-password-form').addEventListener('submit', async (e) => {
        e.preventDefault();

        const oldPassword = document.getElementById('old-password').value;
        const newPassword = document.getElementById('new-password').value;
        const confirmPassword = document.getElementById('confirm-password').value;

        // Validate passwords match
        if (newPassword !== confirmPassword) {
            Swal.fire({
                icon: 'warning',
                title: 'Perhatian',
                text: 'Password baru dan konfirmasi tidak cocok',
                confirmButtonText: 'OK',
                allowOutsideClick: false
            });
            return;
        }

        // Validate new password is not empty
        if (!newPassword || newPassword.length < 1) {
            Swal.fire({
                icon: 'warning',
                title: 'Perhatian',
                text: 'Password baru tidak boleh kosong',
                confirmButtonText: 'OK',
                allowOutsideClick: false
            });
            return;
        }

        // Show loading spinner
        Swal.fire({
            title: 'Memproses...',
            text: 'Mohon tunggu sebentar',
            allowOutsideClick: false,
            didOpen: () => {
                Swal.showLoading();
            }
        });

        try {
            // Change password
            const result = await changePassword(oldPassword, newPassword);

            if (result.success) {
                Swal.close();
                Swal.fire({
                    icon: 'success',
                    title: 'Berhasil',
                    text: 'Password berhasil diubah',
                    confirmButtonText: 'OK',
                    allowOutsideClick: false
                });
                closeSetPasswordModal();
            } else {
                Swal.close();
                Swal.fire({
                    icon: 'error',
                    title: 'Gagal',
                    text: result.message,
                    confirmButtonText: 'OK',
                    allowOutsideClick: false
                });
            }
        } catch (error) {
            console.error('[Change Password] Error:', error);
            Swal.close();
            Swal.fire({
                icon: 'error',
                title: 'Gagal',
                text: 'Gagal mengubah password: ' + error.message,
                confirmButtonText: 'OK',
                allowOutsideClick: false
            });
        }
    });

    // Toggle password visibility
    document.querySelectorAll('.toggle-password').forEach(button => {
        button.addEventListener('click', () => {
            const targetId = button.dataset.target;
            const input = document.getElementById(targetId);
            const icon = button.querySelector('i');
            
            if (input.type === 'password') {
                input.type = 'text';
                icon.classList.remove('fa-eye');
                icon.classList.add('fa-eye-slash');
            } else {
                input.type = 'password';
                icon.classList.remove('fa-eye-slash');
                icon.classList.add('fa-eye');
            }
        });
    });
    
    // Budget month/year change
    document.getElementById('budget-month').addEventListener('change', loadPlanningScreen);
    document.getElementById('budget-year').addEventListener('change', loadPlanningScreen);
    
    // Transaksi filters
    document.getElementById('filter-dompet').addEventListener('change', filterTransaksi);
    document.getElementById('filter-kategori').addEventListener('change', filterTransaksi);
    document.getElementById('filter-tanggal').addEventListener('change', filterTransaksi);
    
    // Add budget button
    document.getElementById('add-budget-btn').addEventListener('click', openBudgetModal);
    
    // Add tabungan button
    document.getElementById('add-tabungan-btn').addEventListener('click', openTabunganModal);

    // Tabungan tipe modal buttons
    document.getElementById('close-tabungan-tipe-modal').addEventListener('click', closeTabunganTipeModal);
    document.getElementById('btn-tipe-emas').addEventListener('click', () => openTabunganFormModal(true));
    document.getElementById('btn-tipe-non-emas').addEventListener('click', () => openTabunganFormModal(false));

    // Withdraw tabungan modal
    document.getElementById('close-withdraw-tabungan-modal').addEventListener('click', () => {
        document.getElementById('withdraw-tabungan-modal').classList.add('hidden');
    });
    document.getElementById('withdraw-tabungan-modal').addEventListener('click', (e) => {
        if (e.target.id === 'withdraw-tabungan-modal') {
            document.getElementById('withdraw-tabungan-modal').classList.add('hidden');
        }
    });

    // Event delegation for withdraw-tabungan-btn buttons
    document.addEventListener('click', (e) => {
        if (e.target.closest('.withdraw-tabungan-btn')) {
            const btn = e.target.closest('.withdraw-tabungan-btn');
            const tabunganId = btn.dataset.id;
            console.log('[withdraw-tabungan-btn] Clicked, tabunganId:', tabunganId);
            openWithdrawTabunganModal(tabunganId);
        }
    });
    document.getElementById('withdraw-tabungan-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        console.log('[withdraw-tabungan-form] Form submitted');
        const tabunganId = document.getElementById('withdraw-tabungan-modal').dataset.tabunganId;
        const dompetTujuan = document.getElementById('withdraw-tabungan-dompet').value;
        console.log('[withdraw-tabungan-form] tabunganId:', tabunganId, 'dompetTujuan:', dompetTujuan);
        if (!dompetTujuan) {
            showToast('Pilih dompet tujuan', 'error');
            return;
        }
        console.log('[withdraw-tabungan-form] Calling withdrawTabungan...');

        // Show loading spinner
        Swal.fire({
            title: 'Memproses...',
            text: 'Mohon tunggu sebentar',
            allowOutsideClick: false,
            didOpen: () => {
                Swal.showLoading();
            }
        });

        try {
            const success = await withdrawTabungan(tabunganId, dompetTujuan);
            console.log('[withdraw-tabungan-form] withdrawTabungan result:', success);
            if (success) {
                Swal.close();
                Swal.fire({
                    icon: 'success',
                    title: 'Berhasil',
                    text: 'Tabungan berhasil ditarik',
                    confirmButtonText: 'OK',
                    allowOutsideClick: false
                });
                document.getElementById('withdraw-tabungan-modal').classList.add('hidden');
                await loadTabunganScreen();
                await loadHomeScreen();
            } else {
                Swal.close();
                Swal.fire({
                    icon: 'error',
                    title: 'Gagal',
                    text: 'Gagal menarik tabungan. Silakan cek browser console (F12) untuk error detail.',
                    confirmButtonText: 'OK',
                    allowOutsideClick: false
                });
            }
        } catch (err) {
            console.error('[withdraw-tabungan-form] Exception:', err);
            Swal.close();
            Swal.fire({
                icon: 'error',
                title: 'Gagal',
                text: 'Error: ' + err.message,
                confirmButtonText: 'OK',
                allowOutsideClick: false
            });
        }
    });
    
    // Profile image edit buttons
    document.getElementById('edit-avatar-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        openUploadImageModal('avatar');
    });
    document.getElementById('edit-bg-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        openUploadImageModal('bg');
    });

    // Profile image remove buttons
    document.getElementById('remove-avatar-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        removeProfileImage('avatar');
    });
    document.getElementById('remove-bg-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        removeProfileImage('bg');
    });

    // Edit Profile modal
    document.getElementById('edit-profile-btn').addEventListener('click', () => {
        document.getElementById('edit-profile-modal').classList.remove('hidden');
    });
    document.getElementById('close-edit-profile-modal').addEventListener('click', () => {
        document.getElementById('edit-profile-modal').classList.add('hidden');
    });
    document.getElementById('edit-avatar-from-modal').addEventListener('click', () => {
        document.getElementById('edit-profile-modal').classList.add('hidden');
        openUploadImageModal('avatar');
    });
    document.getElementById('remove-avatar-from-modal').addEventListener('click', () => {
        document.getElementById('edit-profile-modal').classList.add('hidden');
        removeProfileImage('avatar');
    });
    document.getElementById('edit-bg-from-modal').addEventListener('click', () => {
        document.getElementById('edit-profile-modal').classList.add('hidden');
        openUploadImageModal('bg');
    });
    document.getElementById('remove-bg-from-modal').addEventListener('click', () => {
        document.getElementById('edit-profile-modal').classList.add('hidden');
        removeProfileImage('bg');
    });

    // Click avatar to open lightbox preview
    document.getElementById('profile-avatar').addEventListener('click', async () => {
        const user = await getCurrentUser();
        if (user && user.avatar_url) {
            openLightbox(user.avatar_url);
        }
    });

    // Click profile card background area to open lightbox preview
    const profileCard = document.getElementById('profile-card');
    profileCard.addEventListener('click', async (e) => {
        // Only trigger if clicking on the card itself (not buttons inside it)
        if (e.target.closest('.edit-bg-btn') || e.target.closest('.remove-bg-btn') ||
            e.target.closest('.profile-avatar') || e.target.closest('.profile-actions-top')) {
            return;
        }
        // Toggle actions visibility on tap (for mobile)
        profileCard.classList.toggle('show-actions');
        // Auto-hide after 3 seconds on mobile
        clearTimeout(profileCard._hideActionsTimer);
        profileCard._hideActionsTimer = setTimeout(() => {
            profileCard.classList.remove('show-actions');
        }, 3000);
        const user = await getCurrentUser();
        if (user && user.bg_url) {
            openLightbox(user.bg_url);
        }
    });

    // Lightbox close
    document.getElementById('close-lightbox').addEventListener('click', closeLightbox);
    document.getElementById('lightbox-modal').addEventListener('click', (e) => {
        if (e.target.id === 'lightbox-modal') closeLightbox();
    });

    // Close all modals on backdrop click
    const modalIds = ['transaksi-modal', 'budget-modal', 'tabungan-tipe-modal', 'tabungan-modal',
                      'update-saldo-modal', 'set-password-modal', 'upload-image-modal',
                      'action-modal', 'pindah-dompet-modal', 'confirm-modal',
                      'kategori-master-modal', 'edit-profile-modal', 'withdraw-tabungan-modal'];
    modalIds.forEach(modalId => {
        const modal = document.getElementById(modalId);
        if (modal) {
            modal.addEventListener('click', (e) => {
                if (e.target.id === modalId) {
                    modal.classList.add('hidden');
                }
            });
        }
    });

    // Upload image modal close
    document.getElementById('close-upload-image-modal').addEventListener('click', closeUploadImageModal);
    
    // Upload image file preview
    document.getElementById('upload-image-file').addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        
        try {
            const base64 = await resizeImageToBase64(file, 600, 600, 0.85);
            const preview = document.getElementById('upload-image-preview');
            preview.src = base64;
            preview.classList.remove('hidden');
        } catch (err) {
            console.error('Error previewing image:', err);
            Swal.fire({
                icon: 'error',
                title: 'Gagal',
                text: 'Gagal memuat preview gambar',
                confirmButtonText: 'OK'
            });
        }
    });
    
    // Upload image form submit
    document.getElementById('upload-image-form').addEventListener('submit', async (e) => {
        e.preventDefault();

        const type = document.getElementById('upload-image-type').value;
        const preview = document.getElementById('upload-image-preview');

        if (!preview.src || preview.classList.contains('hidden')) {
            Swal.fire({
                icon: 'warning',
                title: 'Pilih Gambar',
                text: 'Silakan pilih gambar terlebih dahulu',
                confirmButtonText: 'OK'
            });
            return;
        }

        const user = await getCurrentUser();
        if (!user) {
            Swal.fire({
                icon: 'warning',
                title: 'Session Habis',
                text: 'Session habis, silakan login ulang',
                confirmButtonText: 'OK',
                allowOutsideClick: false
            });
            return;
        }

        const base64 = preview.src;
        const updates = type === 'avatar' ? { avatar_url: base64 } : { bg_url: base64 };

        // Show loading spinner
        Swal.fire({
            title: 'Memproses...',
            text: 'Mohon tunggu sebentar',
            allowOutsideClick: false,
            didOpen: () => {
                Swal.showLoading();
            }
        });

        try {
            const result = await updateUserProfile(user.id, updates);

            if (result) {
                Swal.close();
                Swal.fire({
                    icon: 'success',
                    title: 'Berhasil',
                    text: type === 'avatar' ? 'Foto profil berhasil diperbarui' : 'Background berhasil diperbarui',
                    confirmButtonText: 'OK',
                    allowOutsideClick: false
                });
                // Update current user
            Object.assign(user, updates);
            localStorage.setItem('ryufm_current_user', JSON.stringify(user));
            
            // Update UI
            if (type === 'avatar') {
                const avatarImg = document.getElementById('profile-avatar-img');
                const avatarIcon = document.getElementById('profile-avatar-icon');
                avatarImg.src = base64;
                avatarImg.classList.remove('hidden');
                avatarIcon.classList.add('hidden');
                document.getElementById('remove-avatar-btn').classList.remove('hidden');
            } else {
                document.getElementById('profile-card').style.backgroundImage = `url(${base64})`;
            }
            
            closeUploadImageModal();
        } else {
            Swal.close();
            Swal.fire({
                icon: 'error',
                title: 'Gagal',
                text: 'Gagal menyimpan gambar. Coba lagi.',
                confirmButtonText: 'OK',
                allowOutsideClick: false
            });
        }
        } catch (error) {
            console.error('[Upload Image] Error:', error);
            Swal.close();
            Swal.fire({
                icon: 'error',
                title: 'Gagal',
                text: 'Gagal menyimpan: ' + error.message,
                confirmButtonText: 'OK',
                allowOutsideClick: false
            });
        }
    });
});

// Upload Image Modal
function openUploadImageModal(type) {
    document.getElementById('upload-image-modal').classList.remove('hidden');
    document.getElementById('upload-image-type').value = type;
    document.getElementById('upload-image-title').textContent = type === 'avatar' ? 'Ganti Foto Profil' : 'Ganti Background';
    document.getElementById('upload-image-form').reset();
    document.getElementById('upload-image-preview').classList.add('hidden');
    document.getElementById('upload-image-preview').src = '';
}

function closeUploadImageModal() {
    document.getElementById('upload-image-modal').classList.add('hidden');
}

// Lightbox Modal
function openLightbox(src) {
    const lightbox = document.getElementById('lightbox-modal');
    const img = document.getElementById('lightbox-img');
    img.src = src;
    lightbox.classList.remove('hidden');
}

function closeLightbox() {
    document.getElementById('lightbox-modal').classList.add('hidden');
    document.getElementById('lightbox-img').src = '';
    document.getElementById('profile-card').classList.remove('show-actions');
}

// Remove profile image
async function removeProfileImage(type) {
    const user = await getCurrentUser();
    if (!user) return;

    const title = type === 'avatar' ? 'Hapus Foto Profil?' : 'Hapus Background?';
    const text = type === 'avatar' ? 'Foto profil akan dihapus.' : 'Background akan dihapus.';

    const result = await Swal.fire({
        icon: 'warning',
        title: title,
        text: text,
        showCancelButton: true,
        confirmButtonText: 'Hapus',
        cancelButtonText: 'Batal',
        confirmButtonColor: '#ef4444'
    });

    if (!result.isConfirmed) return;

    // Show loading spinner
    Swal.fire({
        title: 'Memproses...',
        text: 'Mohon tunggu sebentar',
        allowOutsideClick: false,
        didOpen: () => {
            Swal.showLoading();
        }
    });

    try {
        const updates = type === 'avatar' ? { avatar_url: null } : { bg_url: null };
        const updateResult = await updateUserProfile(user.id, updates);

        if (updateResult) {
            Swal.close();
            Swal.fire({
                icon: 'success',
                title: 'Berhasil',
                text: type === 'avatar' ? 'Foto profil dihapus' : 'Background dihapus',
                confirmButtonText: 'OK',
                allowOutsideClick: false
            });
            Object.assign(user, updates);
            localStorage.setItem('ryufm_current_user', JSON.stringify(user));

            if (type === 'avatar') {
                document.getElementById('profile-avatar-img').classList.add('hidden');
                document.getElementById('profile-avatar-img').src = '';
                document.getElementById('profile-avatar-icon').classList.remove('hidden');
                document.getElementById('remove-avatar-btn').classList.add('hidden');
            } else {
                document.getElementById('profile-card').style.backgroundImage = '';
            }
        } else {
            Swal.close();
            Swal.fire({
                icon: 'error',
                title: 'Gagal',
                text: 'Gagal menghapus gambar. Coba lagi.',
                confirmButtonText: 'OK',
                allowOutsideClick: false
            });
        }
    } catch (error) {
        console.error('[Remove Profile Image] Error:', error);
        Swal.close();
        Swal.fire({
            icon: 'error',
            title: 'Gagal',
            text: 'Gagal menghapus: ' + error.message,
            confirmButtonText: 'OK',
            allowOutsideClick: false
        });
    }
}

// Resize image to base64 with max dimensions
function resizeImageToBase64(file, maxWidth = 400, maxHeight = 400, quality = 0.8) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = function(e) {
            const img = new Image();
            img.onload = function() {
                let width = img.width;
                let height = img.height;
                
                if (width > maxWidth || height > maxHeight) {
                    const ratio = Math.min(maxWidth / width, maxHeight / height);
                    width *= ratio;
                    height *= ratio;
                }
                
                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, width, height);
                
                const base64 = canvas.toDataURL('image/jpeg', quality);
                resolve(base64);
            };
            img.onerror = reject;
            img.src = e.target.result;
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

async function filterTransaksi() {
    const user = await getCurrentUser();
    let transaksi = await getTransaksi(user.id);
    
    const dompetFilter = document.getElementById('filter-dompet').value;
    const kategoriFilter = document.getElementById('filter-kategori').value;
    const tanggalFilter = document.getElementById('filter-tanggal').value;
    
    const isAdmin = user && user.role === 'admin';
    const currentYear = new Date().getFullYear();

    // Non-admin: hide data from previous years
    if (!isAdmin) {
        transaksi = transaksi.filter(t => {
            const txDate = new Date(t.tanggal);
            return txDate.getFullYear() >= currentYear;
        });
    }

    // Default: show only last 20 days when no filter is selected
    const hasFilter = dompetFilter || kategoriFilter || tanggalFilter;
    if (!hasFilter) {
        const today = new Date();
        const twentyDaysAgo = new Date();
        twentyDaysAgo.setDate(today.getDate() - 20);
        twentyDaysAgo.setHours(0, 0, 0, 0);
        transaksi = transaksi.filter(t => {
            const txDate = new Date(t.tanggal);
            // Set txDate to start of day for accurate comparison
            txDate.setHours(0, 0, 0, 0);
            return txDate >= twentyDaysAgo;
        });
    }
    
    if (dompetFilter) {
        transaksi = transaksi.filter(t => t.dompet === dompetFilter);
    }
    
    if (kategoriFilter) {
        transaksi = transaksi.filter(t => t.kategori === kategoriFilter);
    }
    
    if (tanggalFilter) {
        transaksi = transaksi.filter(t => t.tanggal === tanggalFilter);
    }
    
    await renderTransaksiList(transaksi.reverse());
}
