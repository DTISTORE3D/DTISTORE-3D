// ============================================================================
// APP.JS - LÓGICA COMPLETA DE DTI.STORE3D (CONECTADA A SUPABASE + VERCEL API)
// ============================================================================

const CATEGORIES = [
    { name: "Todos", icon: "fa-border-all" },
    { name: "Uñas, Manicura y Belleza", icon: "fa-wand-magic-sparkles" },
    { name: "Playa, Verano y Piscina", icon: "fa-umbrella-beach" },
    { name: "Decoración de Cuarto", icon: "fa-bed" },
    { name: "Decoración de Sala", icon: "fa-couch" },
    { name: "Decoración de Baño", icon: "fa-bath" },
    { name: "Posa Teléfonos y Tablets", icon: "fa-mobile-screen-button" },
    { name: "Posa Mandos y Gaming", icon: "fa-gamepad" },
    { name: "Lámparas y Litofanías", icon: "fa-lightbulb" },
    { name: "Coleccionables y Figuras", icon: "fa-dragon" },
    { name: "Juguetes Sensoriales y Fidgets", icon: "fa-shapes" },
    { name: "Oficina y Estudio", icon: "fa-laptop" },
    { name: "Cocina, Café y Bar", icon: "fa-mug-hot" },
    { name: "Accesorios para Mascotas", icon: "fa-paw" },
    { name: "Llaveros y Souvenirs", icon: "fa-key" },
    { name: "Macetas y Jardín", icon: "fa-seedling" },
    { name: "Automóvil y Moto", icon: "fa-car" },
    { name: "Repuestos y Piezas Técnicas", icon: "fa-gears" },
    { name: "Personalizados a Medida", icon: "fa-compass-drafting" }
];

const appState = {
    whatsappNumber: "584128920723",
    isAdminLoggedIn: false,
    selectedRateId: null,
    selectedCategory: "Todos",
    searchQuery: "",
    uploadedFilesTemp: [],
    rates: [],
    colorStock: [],
    products: [],
    sales: [],
    chatHistory: [],
    lastQuoteText: "",
    quoteImageBase64: null,
    quoteImageMime: null
};

// ----------------------------------------------------------------------------
// 1. CARGA INICIAL DESDE SUPABASE + SINCRONIZACIÓN BCV
// ----------------------------------------------------------------------------
async function initApp() {
    if (!supabaseClient) {
        showToast("Configura SUPABASE_URL y SUPABASE_ANON_KEY en supabase-config.js", "error");
        return;
    }

    const { data: { session } } = await supabaseClient.auth.getSession();
    appState.isAdminLoggedIn = !!session;

    await Promise.all([
        fetchConfig(),
        fetchRates(),
        fetchColorStock(),
        fetchProducts()
    ]);

    renderRateSelector();
    renderCategoryFilters();
    populateAdminCategorySelect();
    populateQuoteColors();
    renderProductsGrid();

    if (appState.isAdminLoggedIn) {
        syncLiveBCVRates(true);
    }
}

async function fetchConfig() {
    const { data } = await supabaseClient.from('config_tienda').select('*').eq('id', 1).maybeSingle();
    if (data && data.whatsapp_number) {
        appState.whatsappNumber = data.whatsapp_number;
    }
}

async function fetchRates() {
    const { data, error } = await supabaseClient
        .from('tasas_cambio')
        .select('*')
        .order('updated_at', { ascending: true });
    if (error) {
        showToast("Error al cargar tasas: " + error.message, "error");
        return;
    }
    appState.rates = data || [];
    if (appState.rates.length > 0 && !appState.selectedRateId) {
        appState.selectedRateId = appState.rates[0].id;
    }
}

async function fetchColorStock() {
    const { data } = await supabaseClient.from('stock_colores').select('*').order('created_at');
    if (data) appState.colorStock = data;
}

async function fetchProducts() {
    const { data } = await supabaseClient
        .from('productos')
        .select('*, resenas(*)')
        .order('created_at', { ascending: false });

    if (data) {
        appState.products = data.map(p => ({
            id: p.id,
            name: p.name,
            category: p.category,
            priceUSD: Number(p.price_usd),
            deliveryTime: p.delivery_time,
            colors: p.colors || [],
            description: p.description,
            images: p.images || [],
            reviews: p.resenas || []
        }));
    }
}

// ----------------------------------------------------------------------------
// 2. UTILIDADES DE PRECIO, COLORES Y NOTIFICACIONES
// ----------------------------------------------------------------------------
function getActiveRate() {
    return appState.rates.find(r => r.id === appState.selectedRateId) || appState.rates[0] || { name: "BCV", value: 1 };
}

function formatUSD(amount) {
    return `$${Number(amount).toFixed(2)}`;
}

function formatVES(amountUSD) {
    const rate = getActiveRate();
    const ves = Number(amountUSD) * Number(rate.value);
    return `Bs. ${ves.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function getAvailableStockColorNames() {
    return appState.colorStock.filter(c => c.in_stock).map(c => c.name);
}

function getColorHexByName(name) {
    const found = appState.colorStock.find(c => c.name.toLowerCase() === name.toLowerCase());
    return found ? found.hex : "#00D2FF";
}

function getProductActiveColors(product) {
    const inStockNames = getAvailableStockColorNames();
    if (inStockNames.length === 0) return ["Consultar color"];
    const matched = product.colors.filter(c => inStockNames.includes(c));
    return matched.length > 0 ? matched : inStockNames;
}

function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `pointer-events-auto flex items-center gap-2 px-4 py-3 rounded-xl border shadow-xl text-xs sm:text-sm font-medium ${
        type === 'error' ? 'bg-red-950 border-red-500 text-red-100' : 'bg-brand-card border-brand-cyan text-white'
    }`;
    toast.innerHTML = `<span>${message}</span>`;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 3200);
}

// ----------------------------------------------------------------------------
// 3. RENDERIZADO DEL CATÁLOGO Y CATEGORÍAS
// ----------------------------------------------------------------------------
function renderRateSelector() {
    const selector = document.getElementById('currency-rate-selector');
    const headerVal = document.getElementById('header-rate-value');
    if (!appState.rates.length) return;

    selector.innerHTML = appState.rates.map(r => `
        <option value="${r.id}" ${r.id === appState.selectedRateId ? 'selected' : ''}>
            ${r.name} (${Number(r.value).toFixed(2)} Bs.)
        </option>
    `).join('');

    const active = getActiveRate();
    headerVal.textContent = `1 $ = ${Number(active.value).toFixed(2)} Bs.`;
}

function renderCategoryFilters() {
    const container = document.getElementById('category-filters');
    document.getElementById('category-count-label').textContent = CATEGORIES.length - 1;

    container.innerHTML = CATEGORIES.map(cat => {
        const isActive = appState.selectedCategory === cat.name;
        const count = cat.name === "Todos"
            ? appState.products.length
            : appState.products.filter(p => p.category === cat.name).length;

        return `
            <button onclick="selectCategory('${cat.name.replace(/'/g, "\\'")}')" class="px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap border flex items-center gap-2 cursor-pointer ${
                isActive ? 'bg-brand-cyan text-brand-bg border-brand-cyan font-bold' : 'bg-brand-card text-gray-300 border-brand-border hover:border-brand-cyan/50'
            }">
                <i class="fa-solid ${cat.icon}"></i>
                <span>${cat.name}</span>
                <span class="px-1.5 py-0.5 rounded-md text-[10px] ${isActive ? 'bg-brand-bg/20' : 'bg-brand-surface text-gray-400'}">${count}</span>
            </button>
        `;
    }).join('');
}

function selectCategory(catName) {
    appState.selectedCategory = catName;
    renderCategoryFilters();
    renderProductsGrid();
}

function renderProductsGrid() {
    const grid = document.getElementById('products-grid');
    const empty = document.getElementById('empty-state');
    const rate = getActiveRate();

    const filtered = appState.products.filter(p => {
        const matchCat = appState.selectedCategory === "Todos" || p.category === appState.selectedCategory;
        const q = appState.searchQuery.toLowerCase();
        const matchQ = p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
        return matchCat && matchQ;
    });

    if (!filtered.length) {
        grid.innerHTML = '';
        empty.classList.remove('hidden');
        return;
    }

    empty.classList.add('hidden');
    grid.innerHTML = filtered.map(p => {
        const img = p.images[0] || "https://placehold.co/600x600/1E222B/00D2FF?text=DTI.STORE3D";
        const colors = getProductActiveColors(p);
        const avg = p.reviews.length ? (p.reviews.reduce((a, b) => a + b.rating, 0) / p.reviews.length).toFixed(1) : "5.0";

        return `
            <article onclick="openProductModal('${p.id}')" class="group bg-brand-card border border-brand-border hover:border-brand-cyan/60 rounded-2xl overflow-hidden flex flex-col justify-between transition-all hover:-translate-y-1 shadow-lg cursor-pointer">
                <div>
                    <div class="relative aspect-square overflow-hidden bg-brand-surface">
                        <img src="${img}" alt="${p.name}" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500">
                        <div class="absolute top-3 left-3 bg-brand-bg/90 border border-brand-yellow/40 text-brand-yellow text-[11px] font-bold px-2.5 py-1 rounded-lg shadow">
                            <i class="fa-solid fa-clock mr-1"></i>${p.deliveryTime}
                        </div>
                        <div class="absolute top-3 right-3 bg-brand-bg/85 text-white text-xs font-bold px-2 py-1 rounded-lg border border-brand-border">
                            <i class="fa-solid fa-star text-brand-yellow mr-1"></i>${avg}
                        </div>
                    </div>
                    <div class="p-4">
                        <span class="text-[11px] uppercase tracking-wider text-brand-cyan font-semibold">${p.category}</span>
                        <h3 class="font-display font-bold text-base text-white mt-1 line-clamp-2">${p.name}</h3>
                        <p class="text-xs text-gray-300 mt-1.5 line-clamp-3 leading-relaxed">${p.description}</p>
                        <div class="mt-3 inline-flex items-center gap-1.5 bg-brand-yellow/10 border border-brand-yellow/30 text-brand-yellow text-[11px] font-semibold px-2.5 py-1 rounded-lg">
                            <i class="fa-solid fa-hourglass-half"></i>
                            <span>Impresión + entrega: ${p.deliveryTime}</span>
                        </div>
                        <div class="flex items-center gap-1.5 mt-3">
                            <span class="text-[10px] text-gray-400">Colores:</span>
                            ${colors.slice(0, 6).map(c => `<span title="${c}" class="w-3.5 h-3.5 rounded-full border border-brand-bg" style="background-color:${getColorHexByName(c)};"></span>`).join('')}
                        </div>
                    </div>
                </div>
                <div class="p-4 pt-0">
                    <div class="bg-brand-surface border border-brand-border rounded-xl p-3 mb-3 flex items-center justify-between">
                        <div>
                            <span class="text-[10px] text-gray-400 block">USD</span>
                            <span class="font-display font-bold text-lg text-white">${formatUSD(p.priceUSD)}</span>
                        </div>
                        <div class="text-right">
                            <span class="text-[10px] text-brand-cyan block">${rate.name}</span>
                            <span class="font-bold text-sm text-brand-yellow">${formatVES(p.priceUSD)}</span>
                        </div>
                    </div>
                    <button class="w-full bg-brand-surface group-hover:bg-brand-cyan text-white group-hover:text-brand-bg border border-brand-border font-bold text-xs py-2.5 rounded-xl transition-all">
                        Elegir Color y Pedir →
                    </button>
                </div>
            </article>
        `;
    }).join('');
}

// ----------------------------------------------------------------------------
// 4. MODAL DE PRODUCTO Y COMPRA DIRECTA A WHATSAPP
// ----------------------------------------------------------------------------
let currentProductId = null;
let selectedColor = "";
let selectedQty = 1;

function openProductModal(id) {
    const p = appState.products.find(x => x.id === id);
    if (!p) return;
    currentProductId = id;
    selectedColor = getProductActiveColors(p)[0] || "Estándar";
    selectedQty = 1;
    renderProductModal();
    document.getElementById('product-modal').classList.remove('hidden');
}

function closeProductModal() {
    document.getElementById('product-modal').classList.add('hidden');
}

function renderProductModal() {
    const p = appState.products.find(x => x.id === currentProductId);
    if (!p) return;
    const rate = getActiveRate();
    const totalUSD = p.priceUSD * selectedQty;
    const img = p.images[0] || "https://placehold.co/600x600/1E222B/00D2FF?text=DTI.STORE3D";

    document.getElementById('product-modal-content').innerHTML = `
        <div class="p-5 bg-brand-bg/60 border-r border-brand-border flex flex-col justify-between">
            <img src="${img}" class="w-full aspect-square object-cover rounded-2xl border border-brand-border mb-4">
            <div>
                <h4 class="font-display font-bold text-sm text-white mb-2">Reseñas (${p.reviews.length})</h4>
                <div class="space-y-2 max-h-36 overflow-y-auto mb-3">
                    ${p.reviews.map(r => `
                        <div class="bg-brand-card border border-brand-border rounded-xl p-2.5 text-xs">
                            <div class="flex justify-between font-bold text-white"><span>${r.author}</span><span class="text-brand-yellow">${'★'.repeat(r.rating)}</span></div>
                            <p class="text-gray-300 mt-1">${r.comment}</p>
                        </div>
                    `).join('') || '<p class="text-xs text-gray-500">Sin reseñas aún.</p>'}
                </div>
                <form onsubmit="submitReview(event)" class="flex gap-2">
                    <input type="text" id="rev-author" required placeholder="Tu nombre" class="w-28 bg-brand-surface border border-brand-border rounded-lg px-2 py-1.5 text-xs text-white">
                    <select id="rev-rating" class="bg-brand-surface border border-brand-border rounded-lg px-2 py-1.5 text-xs text-brand-yellow font-bold">
                        <option value="5">5★</option><option value="4">4★</option><option value="3">3★</option>
                    </select>
                    <input type="text" id="rev-comment" required placeholder="Tu opinión..." class="flex-1 bg-brand-surface border border-brand-border rounded-lg px-2 py-1.5 text-xs text-white">
                    <button type="submit" class="bg-brand-cyan text-brand-bg font-bold text-xs px-3 rounded-lg cursor-pointer">Enviar</button>
                </form>
            </div>
        </div>
        <div class="p-6 flex flex-col justify-between">
            <div>
                <span class="text-xs font-bold text-brand-cyan uppercase">${p.category}</span>
                <h3 class="font-display font-bold text-2xl text-white mt-1 mb-3">${p.name}</h3>
                <div class="bg-brand-yellow/10 border border-brand-yellow/40 rounded-xl p-3 mb-4 text-xs text-brand-yellow leading-relaxed">
                    <strong><i class="fa-solid fa-clock mr-1"></i>Tiempo total estimado: ${p.deliveryTime}</strong><br>
                    Incluye impresión 3D bajo pedido, acabado y entrega.
                </div>
                <p class="text-sm text-gray-300 mb-5 leading-relaxed whitespace-pre-line">${p.description}</p>
                <div class="mb-4">
                    <span class="block text-xs text-gray-400 uppercase font-bold mb-2">Color: <strong class="text-white">${selectedColor}</strong></span>
                    <div class="flex flex-wrap gap-2">
                        ${getProductActiveColors(p).map(c => `
                            <button type="button" onclick="selectedColor='${c}';renderProductModal()" class="px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 cursor-pointer ${
                                selectedColor === c ? 'bg-brand-cyan text-brand-bg border-brand-cyan font-bold' : 'bg-brand-card text-gray-300 border-brand-border'
                            }">
                                <span class="w-3 h-3 rounded-full" style="background-color:${getColorHexByName(c)};"></span>${c}
                            </button>
                        `).join('')}
                    </div>
                </div>
                <div class="mb-6 flex items-center gap-3">
                    <span class="text-xs text-gray-400 uppercase font-bold">Cantidad:</span>
                    <button onclick="selectedQty=Math.max(1,selectedQty-1);renderProductModal()" class="w-8 h-8 bg-brand-card rounded-lg font-bold cursor-pointer">-</button>
                    <span class="font-bold">${selectedQty}</span>
                    <button onclick="selectedQty++;renderProductModal()" class="w-8 h-8 bg-brand-card rounded-lg font-bold cursor-pointer">+</button>
                </div>
            </div>
            <div class="pt-4 border-t border-brand-border">
                <div class="flex justify-between items-end mb-4">
                    <div><span class="text-xs text-gray-400 block">Total USD</span><span class="font-display font-bold text-3xl text-white">${formatUSD(totalUSD)}</span></div>
                    <div class="text-right"><span class="text-xs text-brand-cyan block">${rate.name}</span><span class="font-display font-bold text-xl text-brand-yellow">${formatVES(totalUSD)}</span></div>
                </div>
                <button onclick="checkoutWhatsApp()" class="w-full bg-green-500 hover:bg-green-400 text-brand-bg font-display font-bold py-4 rounded-xl flex items-center justify-center gap-2 cursor-pointer">
                    <i class="fa-brands fa-whatsapp text-2xl"></i> Terminar Compra en WhatsApp
                </button>
            </div>
        </div>
    `;
}

async function submitReview(e) {
    e.preventDefault();
    const author = document.getElementById('rev-author').value.trim();
    const rating = parseInt(document.getElementById('rev-rating').value, 10);
    const comment = document.getElementById('rev-comment').value.trim();

    await supabaseClient.from('resenas').insert([{ product_id: currentProductId, author, rating, comment }]);
    await fetchProducts();
    renderProductModal();
    renderProductsGrid();
    showToast("¡Reseña publicada!");
}

function checkoutWhatsApp() {
    const p = appState.products.find(x => x.id === currentProductId);
    const rate = getActiveRate();
    const totalUSD = formatUSD(p.priceUSD * selectedQty);
    const totalVES = formatVES(p.priceUSD * selectedQty);

    const msg = `¡Hola *DTI.STORE3D*! 👋 Quiero pedir:\n\n` +
        `🧊 *Producto:* ${p.name}\n` +
        `🎨 *Color:* ${selectedColor}\n` +
        `📦 *Cantidad:* ${selectedQty}\n` +
        `💵 *Total USD:* ${totalUSD}\n` +
        `🇻🇪 *Total Bs. (${rate.name}):* ${totalVES}\n` +
        `⏳ *Tiempo hábil:* ${p.deliveryTime}`;

    window.open(`https://wa.me/${appState.whatsappNumber}?text=${encodeURIComponent(msg)}`, '_blank');
}

function openCustomOrderWhatsApp(summary = "") {
    const text = summary
        ? `¡Hola *DTI.STORE3D*! 👋 Vengo del Asesor IA:\n\n${summary}`
        : `¡Hola *DTI.STORE3D*! 👋 Quiero cotizar una pieza personalizada en 3D.`;
    window.open(`https://wa.me/${appState.whatsappNumber}?text=${encodeURIComponent(text)}`, '_blank');
}

// ----------------------------------------------------------------------------
// 5. PANEL ADMIN CON AUTENTICACIÓN Y STORAGE REAL DE SUPABASE
// ----------------------------------------------------------------------------
function openAdminModal() {
    document.getElementById('admin-modal').classList.remove('hidden');
    updateAdminUI();
}

function closeAdminModal() {
    document.getElementById('admin-modal').classList.add('hidden');
}

function updateAdminUI() {
    document.getElementById('admin-login-view').classList.toggle('hidden', appState.isAdminLoggedIn);
    document.getElementById('admin-dashboard-view').classList.toggle('hidden', !appState.isAdminLoggedIn);
    document.getElementById('admin-logout-btn').classList.toggle('hidden', !appState.isAdminLoggedIn);
    if (appState.isAdminLoggedIn) renderAdminDashboard();
}

document.getElementById('admin-login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('admin-email').value.trim();
    const password = document.getElementById('admin-password').value.trim();

    const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) {
        showToast("Error de acceso: " + error.message, "error");
    } else {
        appState.isAdminLoggedIn = true;
        showToast("Sesión de Administrador iniciada");
        updateAdminUI();
    }
});

async function adminLogout() {
    await supabaseClient.auth.signOut();
    appState.isAdminLoggedIn = false;
    updateAdminUI();
    closeAdminModal();
}

function switchAdminTab(tab) {
    ['rates', 'colors', 'products', 'sales', 'reviews'].forEach(t => {
        document.getElementById(`admin-tab-${t}`).classList.add('hidden');
        const btn = document.getElementById(`tab-btn-${t}`);
        if (btn) {
            btn.className = t === tab
                ? 'admin-tab-btn px-4 py-2 rounded-xl text-xs sm:text-sm font-bold bg-brand-cyan text-brand-bg cursor-pointer transition-all'
                : 'admin-tab-btn px-4 py-2 rounded-xl text-xs sm:text-sm font-bold bg-brand-card text-gray-300 border border-brand-border cursor-pointer transition-all';
        }
    });
    document.getElementById(`admin-tab-${tab}`).classList.remove('hidden');
    if (tab === 'sales') fetchSales();
}

function populateAdminCategorySelect(selected = "") {
    const sel = document.getElementById('prod-category');
    sel.innerHTML = CATEGORIES.filter(c => c.name !== "Todos").map(c =>
        `<option value="${c.name}" ${c.name === selected ? 'selected' : ''}>${c.name}</option>`
    ).join('');
}

function renderAdminDashboard() {
    const activeRate = getActiveRate();
    const kpiProds = document.getElementById('kpi-products-count');
    const kpiColors = document.getElementById('kpi-colors-count');
    const kpiRate = document.getElementById('kpi-active-rate');
    const kpiWa = document.getElementById('kpi-whatsapp');

    if (kpiProds) kpiProds.textContent = appState.products.length;
    if (kpiColors) kpiColors.textContent = appState.colorStock.filter(c => c.in_stock).length;
    if (kpiRate) kpiRate.textContent = `${Number(activeRate.value).toFixed(2)} Bs.`;
    if (kpiWa) kpiWa.textContent = appState.whatsappNumber;

    document.getElementById('admin-rates-list').innerHTML = appState.rates.map(r => `
        <div class="flex items-center justify-between gap-2 bg-brand-surface p-3 rounded-xl border border-brand-border">
            <span class="font-bold text-sm text-white truncate">${r.name}</span>
            <div class="flex items-center gap-2">
                <input type="number" step="0.01" value="${r.value}" onchange="updateRateDB('${r.id}', this.value)" class="w-24 sm:w-28 bg-brand-card border border-brand-border rounded-lg px-2.5 py-1.5 text-right font-bold text-brand-yellow focus:outline-none focus:border-brand-cyan">
                <span class="text-[11px] text-gray-400">Bs.</span>
                <button type="button" onclick="deleteRateDB('${r.id}')" class="text-red-400 hover:bg-red-500/15 p-2 rounded-lg cursor-pointer transition-colors" title="Eliminar tasa">
                    <i class="fa-solid fa-trash text-xs"></i>
                </button>
            </div>
        </div>
    `).join('') || '<p class="text-xs text-gray-400">No hay tasas registradas aún. Pulsa "Sync BCV".</p>';

    document.getElementById('admin-whatsapp-input').value = appState.whatsappNumber;

    document.getElementById('admin-colors-list').innerHTML = appState.colorStock.map(c => `
        <div class="flex items-center justify-between bg-brand-surface p-2.5 rounded-xl border border-brand-border">
            <div class="flex items-center gap-2">
                <span class="w-5 h-5 rounded-full" style="background-color:${c.hex};"></span>
                <span class="text-xs font-bold">${c.name}</span>
            </div>
            <button onclick="toggleColorDB('${c.id}', ${!c.in_stock})" class="text-[11px] px-2 py-1 rounded-lg font-bold cursor-pointer ${c.in_stock ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'}">
                ${c.in_stock ? 'En Stock' : 'Agotado'}
            </button>
        </div>
    `).join('');

    document.getElementById('prod-colors-selector').innerHTML = appState.colorStock.filter(c => c.in_stock).map(c => `
        <label class="inline-flex items-center gap-1 bg-brand-card px-2 py-1 rounded-lg text-xs cursor-pointer">
            <input type="checkbox" name="prod-color-opt" value="${c.name}" checked>
            <span class="w-2.5 h-2.5 rounded-full" style="background-color:${c.hex};"></span>${c.name}
        </label>
    `).join('');

    document.getElementById('admin-prod-count').textContent = appState.products.length;
    document.getElementById('admin-products-list').innerHTML = appState.products.map(p => `
        <div class="flex items-center justify-between bg-brand-surface p-3 rounded-xl border border-brand-border">
            <div>
                <span class="text-[10px] text-brand-cyan uppercase font-bold">${p.category}</span>
                <h5 class="font-bold text-sm text-white">${p.name} (${formatUSD(p.priceUSD)})</h5>
            </div>
            <button onclick="deleteProductDB('${p.id}')" class="text-red-400 hover:bg-red-500/10 p-2 rounded-lg cursor-pointer"><i class="fa-solid fa-trash"></i></button>
        </div>
    `).join('');

    renderSalesList();
}

async function fetchSales() {
    const { data, error } = await supabaseClient
        .from('movimientos_caja')
        .select('*')
        .order('created_at', { ascending: false });
    if (error) {
        showToast("Error al cargar ventas: " + error.message, "error");
        return;
    }
    appState.sales = data || [];
    renderSalesList();
}

function renderSalesList() {
    const listEl = document.getElementById('admin-sales-list');
    if (!listEl) return;

    let totalIn = 0;
    let totalOut = 0;
    appState.sales.forEach(s => {
        if (s.tipo === 'ingreso') totalIn += Number(s.monto_usd);
        else totalOut += Number(s.monto_usd);
    });

    const inEl = document.getElementById('sales-total-in');
    const outEl = document.getElementById('sales-total-out');
    const netEl = document.getElementById('sales-net-balance');
    const countEl = document.getElementById('sales-count');

    if (inEl) inEl.textContent = formatUSD(totalIn);
    if (outEl) outEl.textContent = formatUSD(totalOut);
    if (netEl) netEl.textContent = formatUSD(totalIn - totalOut);
    if (countEl) countEl.textContent = appState.sales.length;

    if (!appState.sales.length) {
        listEl.innerHTML = '<p class="text-xs text-gray-400 py-6 text-center">No hay ventas ni gastos registrados aún.</p>';
        return;
    }

    listEl.innerHTML = appState.sales.map(s => {
        const isIn = s.tipo === 'ingreso';
        const fecha = new Date(s.created_at).toLocaleDateString('es-VE', { day: '2-digit', month: 'short', year: 'numeric' });
        return `
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-brand-surface p-3 rounded-xl border ${isIn ? 'border-green-500/20' : 'border-red-500/20'}">
                <div>
                    <div class="flex items-center gap-2 flex-wrap">
                        <span class="text-[10px] font-bold px-2 py-0.5 rounded-md ${isIn ? 'bg-green-500/15 text-green-400' : 'bg-red-500/15 text-red-400'}">${isIn ? 'INGRESO' : 'EGRESO'}</span>
                        <span class="text-[11px] font-semibold text-white">${s.cliente}</span>
                        ${s.telefono ? `<span class="text-[10px] text-gray-400">${s.telefono}</span>` : ''}
                        <span class="text-[10px] text-gray-500">• ${fecha}</span>
                    </div>
                    <p class="text-xs text-gray-300 mt-1">${s.concepto} • <span class="text-brand-cyan">${s.metodo_pago}</span> • <span class="text-brand-yellow">${s.estado}</span></p>
                </div>
                <div class="flex items-center justify-between sm:justify-end gap-3">
                    <div class="text-right">
                        <span class="font-display font-bold text-sm ${isIn ? 'text-green-400' : 'text-red-400'}">${isIn ? '+' : '-'}${formatUSD(s.monto_usd)}</span>
                        <span class="text-[10px] text-gray-400 block">Bs. ${Number(s.monto_ves || 0).toLocaleString('es-VE', { minimumFractionDigits: 2 })}</span>
                    </div>
                    <button onclick="deleteSaleDB('${s.id}')" class="text-red-400 hover:bg-red-500/10 p-2 rounded-lg cursor-pointer" title="Eliminar"><i class="fa-solid fa-trash text-xs"></i></button>
                </div>
            </div>
        `;
    }).join('');
}

const saleForm = document.getElementById('sale-form');
if (saleForm) {
    saleForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const tipo = document.getElementById('sale-type').value;
        const cliente = document.getElementById('sale-client').value.trim();
        const telefono = document.getElementById('sale-phone').value.trim();
        const concepto = document.getElementById('sale-concept').value.trim();
        const monto_usd = parseFloat(document.getElementById('sale-usd').value);
        const metodo_pago = document.getElementById('sale-method').value;
        const estado = document.getElementById('sale-status').value;
        const rate = getActiveRate();
        const monto_ves = Number((monto_usd * Number(rate.value)).toFixed(2));

        const { error } = await supabaseClient.from('movimientos_caja').insert([{
            tipo, cliente, telefono, concepto, monto_usd, monto_ves, metodo_pago, estado
        }]);
        if (error) {
            showToast("Error al guardar movimiento: " + error.message, "error");
            return;
        }
        e.target.reset();
        await fetchSales();
        showToast(tipo === 'ingreso' ? "¡Venta registrada en caja!" : "Gasto registrado en caja");
    });
}

async function deleteSaleDB(id) {
    const { error } = await supabaseClient.from('movimientos_caja').delete().eq('id', id);
    if (error) {
        showToast("Error al eliminar: " + error.message, "error");
        return;
    }
    await fetchSales();
    showToast("Movimiento eliminado");
}

async function updateRateDB(id, val) {
    const numVal = parseFloat(val);
    if (isNaN(numVal) || numVal <= 0) {
        showToast("Ingresa un valor de tasa válido", "error");
        return;
    }
    const { error } = await supabaseClient.from('tasas_cambio').update({ value: numVal, updated_at: new Date().toISOString() }).eq('id', id);
    if (error) {
        showToast("Error al guardar tasa: " + error.message, "error");
        return;
    }
    await fetchRates();
    renderRateSelector();
    renderProductsGrid();
    renderAdminDashboard();
    showToast("Tasa actualizada en la nube");
}

async function deleteRateDB(id) {
    const { error } = await supabaseClient.from('tasas_cambio').delete().eq('id', id);
    if (error) {
        showToast("Error al eliminar tasa: " + error.message, "error");
        return;
    }
    if (appState.selectedRateId === id) {
        appState.selectedRateId = null;
    }
    await fetchRates();
    renderRateSelector();
    renderProductsGrid();
    renderAdminDashboard();
    showToast("Tasa eliminada");
}

async function syncLiveBCVRates(silent = false) {
    const btn = document.getElementById('btn-sync-bcv');
    if (btn && !silent) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Sincronizando...';
    }
    try {
        const res = await fetch('https://ve.dolarapi.com/v1/dolares');
        if (!res.ok) throw new Error('No se pudo conectar con la API del BCV');
        const list = await res.json();
        const oficial = list.find(d => d.fuente === 'oficial');
        const paralelo = list.find(d => d.fuente === 'paralelo');

        if (oficial && oficial.promedio) {
            const bcvRow = appState.rates.find(r => r.name.toLowerCase().includes('bcv'));
            if (bcvRow) {
                await supabaseClient.from('tasas_cambio').update({ value: Number(oficial.promedio.toFixed(2)), updated_at: new Date().toISOString() }).eq('id', bcvRow.id);
            } else {
                await supabaseClient.from('tasas_cambio').insert([{ name: 'Tasa BCV', value: Number(oficial.promedio.toFixed(2)) }]);
            }
        }

        if (paralelo && paralelo.promedio) {
            const parRow = appState.rates.find(r => r.name.toLowerCase().includes('paralelo'));
            if (parRow) {
                await supabaseClient.from('tasas_cambio').update({ value: Number(paralelo.promedio.toFixed(2)), updated_at: new Date().toISOString() }).eq('id', parRow.id);
            } else {
                await supabaseClient.from('tasas_cambio').insert([{ name: 'Tasa Paralelo', value: Number(paralelo.promedio.toFixed(2)) }]);
            }
        }

        await fetchRates();
        renderRateSelector();
        renderProductsGrid();
        if (appState.isAdminLoggedIn) renderAdminDashboard();
        if (!silent) showToast("¡Tasa oficial del BCV sincronizada!");
    } catch (err) {
        if (!silent) showToast("Error al sincronizar BCV: " + err.message, "error");
    } finally {
        if (btn && !silent) {
            btn.disabled = false;
            btn.innerHTML = '<i class="fa-solid fa-rotate"></i> Sync BCV';
        }
    }
}

document.getElementById('add-rate-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('new-rate-name').value.trim();
    const value = parseFloat(document.getElementById('new-rate-value').value);
    const { error } = await supabaseClient.from('tasas_cambio').insert([{ name, value }]);
    if (error) {
        showToast("Error al añadir tasa: " + error.message, "error");
        return;
    }
    e.target.reset();
    await fetchRates();
    renderRateSelector();
    renderAdminDashboard();
    showToast("Tasa añadida en Supabase");
});

async function saveWhatsAppConfig() {
    let num = document.getElementById('admin-whatsapp-input').value.replace(/\D/g, '');
    if (num.startsWith('0')) num = '58' + num.slice(1);
    if (num.length < 10) {
        showToast("Ingresa un número válido (ej. 584128920723)", "error");
        return;
    }
    const { error } = await supabaseClient.from('config_tienda').upsert({
        id: 1,
        whatsapp_number: num,
        updated_at: new Date().toISOString()
    });
    if (error) {
        showToast("Error al guardar WhatsApp: " + error.message, "error");
        return;
    }
    appState.whatsappNumber = num;
    renderAdminDashboard();
    showToast("WhatsApp guardado: +" + num);
}

document.getElementById('add-stock-color-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('stock-color-name').value.trim();
    const hex = document.getElementById('stock-color-hex').value;
    const material = document.getElementById('stock-color-material').value;
    await supabaseClient.from('stock_colores').insert([{ name, hex, material, in_stock: true }]);
    await fetchColorStock();
    renderAdminDashboard();
    renderProductsGrid();
    showToast("Color añadido al inventario");
});

async function toggleColorDB(id, status) {
    await supabaseClient.from('stock_colores').update({ in_stock: status }).eq('id', id);
    await fetchColorStock();
    renderAdminDashboard();
    renderProductsGrid();
}

function handleImageUpload(e) {
    appState.uploadedFilesTemp = Array.from(e.target.files);
    const grid = document.getElementById('upload-preview-grid');
    grid.innerHTML = appState.uploadedFilesTemp.map(file =>
        `<img src="${URL.createObjectURL(file)}" class="w-full aspect-square object-cover rounded-lg border border-brand-border">`
    ).join('');
}

document.getElementById('product-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('prod-name').value.trim();
    const category = document.getElementById('prod-category').value;
    const price_usd = parseFloat(document.getElementById('prod-price').value);
    const delivery_time = document.getElementById('prod-delivery').value.trim();
    const description = document.getElementById('prod-desc').value.trim();
    const colors = Array.from(document.querySelectorAll('input[name="prod-color-opt"]:checked')).map(cb => cb.value);

    const imageUrls = [];
    for (const file of appState.uploadedFilesTemp) {
        const fileName = `${Date.now()}-${file.name.replace(/\s+/g, '_')}`;
        const { error } = await supabaseClient.storage.from('productos-3d').upload(fileName, file);
        if (!error) {
            const { data: pub } = supabaseClient.storage.from('productos-3d').getPublicUrl(fileName);
            imageUrls.push(pub.publicUrl);
        }
    }

    await supabaseClient.from('productos').insert([{
        name, category, price_usd, delivery_time, colors, description, images: imageUrls
    }]);

    e.target.reset();
    appState.uploadedFilesTemp = [];
    document.getElementById('upload-preview-grid').innerHTML = '';
    await fetchProducts();
    renderCategoryFilters();
    renderProductsGrid();
    renderAdminDashboard();
    showToast("¡Producto publicado en Supabase!");
});

async function deleteProductDB(id) {
    await supabaseClient.from('productos').delete().eq('id', id);
    await fetchProducts();
    renderCategoryFilters();
    renderProductsGrid();
    renderAdminDashboard();
}

// ----------------------------------------------------------------------------
// 6. COTIZADOR 3D INTELIGENTE (GEMINI VISION) + ASESOR VIRTUAL IA
// ----------------------------------------------------------------------------
function openQuoteModal() {
    populateQuoteColors();
    document.getElementById('quote-modal').classList.remove('hidden');
}

function closeQuoteModal() {
    document.getElementById('quote-modal').classList.add('hidden');
}

function populateQuoteColors() {
    const sel = document.getElementById('quote-color');
    if (!sel) return;
    const colors = getAvailableStockColorNames();
    const list = colors.length ? colors : ["Negro Mate", "Blanco", "Azul Cian", "Amarillo", "Otro a consultar"];
    sel.innerHTML = list.map(c => `<option value="${c}">${c}</option>`).join('');
}

function previewQuoteImage(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    document.getElementById('quote-file-label').textContent = file.name;
    const reader = new FileReader();
    reader.onload = () => {
        const result = reader.result;
        const preview = document.getElementById('quote-image-preview');
        preview.src = result;
        preview.classList.remove('hidden');
        const parts = result.split(',');
        appState.quoteImageBase64 = parts[1];
        appState.quoteImageMime = file.type || 'image/jpeg';
    };
    reader.readAsDataURL(file);
}

const aiQuoteForm = document.getElementById('ai-quote-form');
if (aiQuoteForm) {
    aiQuoteForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const desc = document.getElementById('quote-desc').value.trim();
        const size = document.getElementById('quote-size').value;
        const color = document.getElementById('quote-color').value;
        const btn = document.getElementById('btn-submit-quote');
        const resBox = document.getElementById('quote-result-box');
        const resText = document.getElementById('quote-result-text');
        const rate = getActiveRate();

        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Analizando pieza con IA...';

        try {
            const userParts = [{
                text: `Cotiza esta pieza 3D para un cliente en Venezuela:\n- Descripción: ${desc}\n- Tamaño: ${size}\n- Color elegido: ${color}\n- Tasa activa (${rate.name}): ${Number(rate.value).toFixed(2)} Bs/USD.`
            }];
            if (appState.quoteImageBase64) {
                userParts.push({
                    inlineData: {
                        mimeType: appState.quoteImageMime || 'image/jpeg',
                        data: appState.quoteImageBase64
                    }
                });
            }

            const sysPrompt = `Eres el Cotizador Oficial de DTI.STORE3D en Venezuela. Responde en español, claro, persuasivo y estructurado.
SIEMPRE debes dar un estimado/estipulado aproximado (nunca evadas dar un precio):
1. Precio estipulado en USD (un rango realista según el tamaño y complejidad, ej: $5 - $8 para pequeño, $10 - $18 para mediano, $20 - $35 para grande, $35+ para extra grande) y su equivalente exacto en Bolívares usando la tasa ${Number(rate.value).toFixed(2)} Bs/USD (${rate.name}).
2. Tiempo estimado de impresión + acabado + entrega (incluye SIEMPRE un margen realista por posibles cortes eléctricos en Venezuela, ej. 2 a 5 días hábiles según tamaño).
3. Material recomendado (PLA+, PLA Silk, PETG o Resina HD) y por qué.
4. Por último, dile SIEMPRE que escriba a nuestro WhatsApp para confirmar y darle el precio exacto.`;

            const res = await fetch('/api/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    contents: [{ role: 'user', parts: userParts }],
                    systemInstruction: { parts: [{ text: sysPrompt }] }
                })
            });

            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || 'Error en el servidor IA');
            }
            const reply = data.candidates?.[0]?.content?.parts?.[0]?.text;
            if (!reply) {
                throw new Error('Gemini no devolvió texto.');
            }

            appState.lastQuoteText = `Cotización IA:\n• Pieza: ${desc}\n• Tamaño: ${size}\n• Color: ${color}\n\n${reply}`;
            resText.textContent = reply;
            resBox.classList.remove('hidden');
        } catch (err) {
            resText.textContent = `⚠️ Error al conectar con la IA: ${err.message}\n\n(Verifica que GEMINI_API_KEY esté guardada en Vercel -> Settings -> Environment Variables y vuelve a desplegar).`;
            resBox.classList.remove('hidden');
            showToast("Error IA: " + err.message, "error");
        } finally {
            btn.disabled = false;
            btn.innerHTML = '<i class="fa-solid fa-sparkles"></i> Calcular Cotización con IA';
        }
    });
}

function sendQuoteToWhatsApp() {
    openCustomOrderWhatsApp(appState.lastQuoteText || "Quiero cotizar una pieza personalizada 3D.");
}

function toggleAIChat() {
    const win = document.getElementById('ai-chat-window');
    const teaser = document.getElementById('ai-chat-teaser');
    if (teaser) teaser.classList.add('hidden');
    win.classList.toggle('hidden');
}

document.getElementById('ai-chat-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = document.getElementById('ai-chat-input');
    const text = input.value.trim();
    if (!text) return;
    input.value = '';

    const box = document.getElementById('ai-chat-messages');
    box.innerHTML += `<div class="ml-auto max-w-[85%] bg-brand-cyan text-brand-bg font-medium rounded-2xl rounded-tr-none p-3">${text}</div>`;
    const typingId = 'typing-' + Date.now();
    box.innerHTML += `<div id="${typingId}" class="mr-auto bg-brand-card border border-brand-border text-gray-400 rounded-2xl p-3 text-xs"><i class="fa-solid fa-spinner fa-spin mr-1"></i> Pensando...</div>`;
    box.scrollTop = box.scrollHeight;

    appState.chatHistory.push({ role: 'user', parts: [{ text }] });

    try {
        const rate = getActiveRate();
        const catalogInfo = appState.products.length
            ? appState.products.map(p => `${p.name} (${formatUSD(p.priceUSD)} / ${formatVES(p.priceUSD)}, entrega: ${p.deliveryTime})`).join('; ')
            : 'Catálogo en constante actualización bajo pedido';
        const sysText = `Eres el Asesor Virtual de Ventas de DTI.STORE3D ("De tu imaginación 3D") en Venezuela.
Personalidad: cercano, experto en impresión 3D, persuasivo e inteligente.
Tasa activa: ${rate.name} = ${Number(rate.value).toFixed(2)} Bs/USD.
Reglas:
- Si el cliente pregunta por un precio o idea, SIEMPRE da un estipulado/rango aproximado en USD y en Bolívares (${rate.name}).
- Todas las piezas se imprimen bajo pedido; considera tiempos realistas en Venezuela (incluyendo margen por posibles cortes de luz).
- Catálogo actual: ${catalogInfo}.
- Colores en stock: ${getAvailableStockColorNames().join(', ') || 'Consultar'}.
- Al final de cada cotización o recomendación, invítalo siempre a escribir a WhatsApp para darle el precio exacto.`;

        const res = await fetch('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                contents: appState.chatHistory.slice(-8),
                systemInstruction: { parts: [{ text: sysText }] }
            })
        });
        const data = await res.json();
        if (!res.ok) {
            throw new Error(data.error || 'Error en /api/chat');
        }
        const reply = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!reply) {
            throw new Error('Respuesta vacía de Gemini');
        }
        appState.chatHistory.push({ role: 'model', parts: [{ text: reply }] });

        document.getElementById(typingId)?.remove();
        box.innerHTML += `<div class="mr-auto max-w-[90%] bg-brand-card border border-brand-border text-gray-200 rounded-2xl rounded-tl-none p-3 leading-relaxed">${reply.replace(/\n/g, '<br>')}</div>`;
    } catch (err) {
        document.getElementById(typingId)?.remove();
        box.innerHTML += `<div class="mr-auto bg-red-950/80 border border-red-500/50 text-red-100 rounded-2xl p-3 text-xs">⚠️ <strong>Error IA:</strong> ${err.message}</div>`;
    }
    box.scrollTop = box.scrollHeight;
});

document.getElementById('currency-rate-selector').addEventListener('change', (e) => {
    appState.selectedRateId = e.target.value;
    renderRateSelector();
    renderProductsGrid();
});

document.getElementById('search-input').addEventListener('input', (e) => {
    appState.searchQuery = e.target.value;
    renderProductsGrid();
});

window.addEventListener('DOMContentLoaded', initApp);
