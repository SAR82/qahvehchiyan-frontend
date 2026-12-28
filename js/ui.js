/* ui.js — زیرساخت مشترک رابط کاربری (گام ۰)
 * وابستگی: auth.js (getUser, logout) باید قبل از این فایل لود شود.
 * هیچ API ای صدا زده نمی‌شود و هیچ منطق کسب‌وکاری اینجا نیست.
 */
(function (global) {
    'use strict';

    /* ---------- escape (جلوگیری از XSS) ---------- */
    class SafeHtml { constructor(s) { this.s = s; } toString() { return this.s; } }
    const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    const esc = v => (v == null ? '' : String(v).replace(/[&<>"']/g, c => ESC[c]));
    const raw = s => new SafeHtml(String(s));
    const part = v => Array.isArray(v) ? v.map(part).join('') : (v instanceof SafeHtml ? v.s : esc(v));
    // استفاده: el.innerHTML = html`<b>${product.name}</b>`  ← مقادیر خودکار escape می‌شوند
    function html(strings, ...vals) {
        let out = strings[0];
        vals.forEach((v, i) => { out += part(v) + strings[i + 1]; });
        return new SafeHtml(out);
    }

    /* ---------- نقش‌ها و دسترسی (فقط برای نمایش؛ مرجع نهایی Backend است) ---------- */
    // کپی از $rolePermissions در Laravel. هر تغییر آنجا باید اینجا هم اعمال شود.
    const PERMISSIONS_BY_ROLE = {
        owner: ['*'],
        manager: ['order.*', 'inventory.*', 'product.*', 'report.read', 'users.read', 'payment.create', 'finance.*', 'table.*', 'discount.*'],
        cashier: ['order.create', 'order.read', 'order.cancel', 'payment.create', 'product.read', 'table.read'],
        warehouse_keeper: ['inventory.read', 'inventory.write'],
    };
    const ROLE_LABELS = { owner: 'مالک', manager: 'مدیر', cashier: 'صندوق‌دار', warehouse_keeper: 'انباردار' };

    const currentUser = () => (typeof global.getUser === 'function' ? global.getUser() : null);
    function permsOf(user) {
        if (user && Array.isArray(user.permissions)) return user.permissions; // اگر /me بعداً بدهد
        return PERMISSIONS_BY_ROLE[user && user.role] || [];
    }
    function can(perm, user) {
        return permsOf(user || currentUser()).some(p =>
            p === '*' || p === perm || (p.endsWith('.*') && perm.startsWith(p.slice(0, -1))));
    }
    // دکمه‌هایی با data-need="inventory.write" بدون دسترسی، disabled می‌شوند
    function applyPermissions(root) {
        (root || document).querySelectorAll('[data-need]').forEach(el => {
            const ok = can(el.dataset.need);
            el.disabled = !ok;
            el.title = ok ? '' : 'دسترسی این عملیات برای نقش شما فعال نیست';
        });
    }

    /* ---------- Toast ---------- */
    function toast(message, type) {
        let box = document.getElementById('ui-toasts');
        if (!box) {
            box = document.createElement('div');
            box.id = 'ui-toasts'; box.className = 'ui-toasts'; box.setAttribute('aria-live', 'polite');
            document.body.appendChild(box);
        }
        const el = document.createElement('div');
        el.className = 'ui-toast' + (type ? ' ui-' + type : '');
        el.textContent = message;
        box.appendChild(el);
        setTimeout(() => el.remove(), 4000);
    }

    /* ---------- Modal / Confirm ---------- */
    // content: Node | SafeHtml | string (string به‌صورت متن ساده نمایش داده می‌شود)
    function dialog({ title, content, actions = [], onClose, role = 'dialog' }) {
        const prevFocus = document.activeElement;
        const ov = document.createElement('div');
        ov.className = 'ui-ov';
        const dlg = document.createElement('div');
        dlg.className = 'ui-dlg';
        dlg.setAttribute('role', role);
        dlg.setAttribute('aria-modal', 'true');
        const h = document.createElement('h2'); h.textContent = title || '';
        const body = document.createElement('div'); body.className = 'ui-dlg-body';
        if (content instanceof Node) body.appendChild(content);
        else if (content instanceof SafeHtml) body.innerHTML = content.s;
        else body.textContent = content || '';
        const act = document.createElement('div'); act.className = 'ui-dlg-act';
        dlg.append(h, body, act); ov.appendChild(dlg); document.body.appendChild(ov);

        function close(result) {
            document.removeEventListener('keydown', onKey);
            ov.remove();
            if (prevFocus && prevFocus.focus) prevFocus.focus();
            if (onClose) onClose(result);
        }
        function onKey(e) { if (e.key === 'Escape') close(false); }
        document.addEventListener('keydown', onKey);
        ov.addEventListener('mousedown', e => { if (e.target === ov) close(false); });

        actions.forEach(a => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'ui-btn' + (a.variant ? ' ui-' + a.variant : '');
            b.textContent = a.label;
            b.addEventListener('click', async () => {
                if (a.onClick) { const r = await a.onClick(close); if (r === false) return; }
                if (a.close !== false) close(a.result);
            });
            act.appendChild(b);
        });
        const first = act.querySelector('button') || dlg;
        if (first.focus) first.focus();
        return { close, element: dlg, body };
    }

    // جایگزین confirm() بومی؛ Promise<boolean> برمی‌گرداند
    function confirmDialog({ title, message, confirmText = 'تأیید', cancelText = 'انصراف', danger = false }) {
        return new Promise(resolve => {
            dialog({
                title, content: message, role: 'alertdialog',
                actions: [
                    { label: confirmText, variant: danger ? 'danger' : '', result: true },
                    { label: cancelText, variant: 'outline', result: false },
                ],
                onClose: r => resolve(r === true),
            });
        });
    }

    /* ---------- مدیریت خطای API (جایگزین showError/alert پراکنده) ---------- */
    function apiError(err, opts) {
        if (err && err.status === 401) {
            toast('نشست شما منقضی شده است. دوباره وارد شوید.', 'err');
            const out = opts && opts.admin ? global.adminLogout : global.logout;
            setTimeout(() => out && out(), 1500);
            return;
        }
        if (err && err.status === 403 && !err.message) { toast('شما به این بخش دسترسی ندارید.', 'err'); return; }
        toast((err && err.message) || 'خطای ناشناخته', 'err');
    }

    /* ---------- حالت‌های Loading / Empty / Error ---------- */
    const stateLoading = () => raw('<div class="ui-state"><div class="ui-skel"></div><div class="ui-skel" style="width:70%"></div><div class="ui-skel" style="width:85%"></div></div>');
    const stateEmpty = (title, hint) => html`<div class="ui-state"><b>${title}</b><small>${hint || ''}</small></div>`;
    const stateError = (message) => html`<div class="ui-state ui-error"><b>دریافت اطلاعات انجام نشد</b><small>${message || ''}</small></div>`;

    /* ---------- Shell (Sidebar + Topbar + Page Header) ---------- */
    // page: صفحه‌ی مقصد؛ key: برای manage.html همان hash تب (گزینه ب)
    const NAV = [
        { group: 'پیشخوان', label: 'صندوق',    page: 'cashier.html', perm: 'order.create' },
        { group: 'مدیریت',  label: 'محصولات',  page: 'manage.html', key: 'products',  perm: 'product.read' },
        { group: 'مدیریت',  label: 'میزها',    page: 'manage.html', key: 'tables',    perm: 'table.read' },
        { group: 'مدیریت',  label: 'انبار',    page: 'manage.html', key: 'inventory', perm: 'inventory.read' },
        { group: 'مدیریت',  label: 'حسابداری', page: 'manage.html', key: 'finance',   perm: 'finance.read' },
        { group: 'مدیریت',  label: 'گزارش‌ها', page: 'manage.html', key: 'reports',   perm: 'report.read' },
        { group: 'مدیریت',  label: 'کارمندان', page: 'manage.html', key: 'users',     perm: 'users.read' },
        { group: 'مدیریت',  label: 'منو', page: 'manage.html', key: 'menu', perm: 'product.write' },
        { group: 'مدیریت',  label: 'دستیار هوشمند', page: 'manage.html', key: 'ai', perm: 'finance.write' },
        { group: 'حساب',    label: 'اشتراک',   page: 'subscribe.html', ownerOnly: true },
    ];
    const hrefOf = n => n.page + (n.key ? '#' + n.key : '');
    let customNav = null;      // منوی سفارشی (پنل ادمین)
    let defaultKey = 'products';

    function isActive(n) {
        if (!location.pathname.endsWith('/' + n.page)) return false;
        return !n.key || n.key === (location.hash.slice(1) || defaultKey);
    }

    function navHtml(user) {
        const items = customNav || NAV.filter(n => n.ownerOnly ? user.role === 'owner' : can(n.perm, user));
        let group = '';
        return html`${items.map(n => {
            const head = n.group !== group ? html`<div class="ui-grp">${n.group}</div>` : '';
            group = n.group;
            return html`${head}<a class="ui-nav${isActive(n) ? ' ui-on' : ''}" href="${hrefOf(n)}">${n.label}</a>`;
        })}`;
    }

    function applyTheme() {
        let t = null;
        try { t = localStorage.getItem('ui_theme'); } catch (e) { /* ignore */ }
        if (t) document.documentElement.dataset.theme = t;
    }
    function toggleTheme() {
        const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
        document.documentElement.dataset.theme = next;
        try { localStorage.setItem('ui_theme', next); } catch (e) { /* ignore */ }
    }

    /**
     * mountShell({ content: '#pageContent', title: 'انبار', crumbs: ['مدیریت','انبار'], logout: fn? })
     * محتوای موجود صفحه (content) را داخل Shell منتقل می‌کند. DOM داخل content دست‌نخورده می‌ماند،
     * بنابراین idها و رویدادهای فعلی صفحه کار می‌کنند.
     * خروجی: { actions } — المانی برای قرار دادن دکمه‌ی اصلی صفحه.
     */
    function mountShell(opts) {
        customNav = opts.nav || null;
        defaultKey = opts.defaultKey || 'products';
        const user = opts.user || currentUser() || {};
        const content = document.querySelector(opts.content);
        if (!content) throw new Error('ui.js: المان محتوا پیدا نشد: ' + opts.content);

        const crumbs = (opts.crumbs || []).map(esc).join(' / ');
        const app = document.createElement('div');
        app.className = 'ui-app';
        app.innerHTML = html`
            <aside class="ui-sb" id="ui-sb">
                <div class="ui-brand"><i>Q</i>قهوه‌چیان</div>
                <nav id="ui-nav">${navHtml(user)}</nav>
                <div class="ui-sb-foot">
                    <div>${user.phone || ''}</div>
                    <button type="button" class="ui-btn ui-outline ui-sm" id="ui-logout" style="margin-top:8px;color:#D9CDBB;border-color:#3A2E25">خروج</button>
                </div>
            </aside>
            <div>
                <header class="ui-top">
                    <button type="button" class="ui-btn ui-outline ui-sm ui-menu-btn" id="ui-menu" aria-label="منو">☰</button>
                    <span class="ui-cafe" id="ui-cafe">${opts.cafeLabel || (user.cafe && user.cafe.name) || 'کافه'}</span>
                    <span class="ui-chip" id="ui-role">${opts.roleLabel || ROLE_LABELS[user.role] || user.role || ''}</span>
                    <span class="ui-spacer"></span>
                    <button type="button" class="ui-btn ui-outline ui-sm" id="ui-theme">تیره / روشن</button>
                </header>
                <main class="ui-page">
                    <div class="ui-ph">
                        <div>
                            <div class="ui-crumb" id="ui-crumb">${raw(crumbs)}</div>
                            <h1 id="ui-title">${opts.title || ''}</h1>
                        </div>
                        <div class="ui-actions" id="ui-actions"></div>
                    </div>
                    <div id="ui-slot"></div>
                </main>
            </div>`.toString();

        content.parentNode.insertBefore(app, content);
        app.querySelector('#ui-slot').appendChild(content);

        app.querySelector('#ui-menu').addEventListener('click', () => app.querySelector('#ui-sb').classList.toggle('ui-open'));
        app.querySelector('#ui-theme').addEventListener('click', toggleTheme);
        app.querySelector('#ui-logout').addEventListener('click', () => (opts.logout || global.logout)());
        global.addEventListener('hashchange', () => {
            app.querySelector('#ui-nav').innerHTML = navHtml(currentUser() || {}).toString();
        });
        applyPermissions(app);

        // نوار «ورود مدیر مرکزی به پنل کافه» (فقط صفحات کافه، نه پنل ادمین)
        let imp = null;
        try { imp = JSON.parse(localStorage.getItem('impersonation') || 'null'); } catch (e) { imp = null; }
        if (imp && !opts.nav) {
            document.documentElement.classList.add('ui-has-imp');
            const bar = document.createElement('div');
            bar.className = 'ui-imp';
            bar.innerHTML = html`<span>شما به‌عنوان مدیر مرکزی وارد پنل «${imp.cafe}» شده‌اید (حداکثر ۲ ساعت).</span><button type="button" class="ui-btn ui-sm" id="ui-imp-back">بازگشت به مدیریت مرکزی</button>`.toString();
            document.body.appendChild(bar);
            bar.querySelector('#ui-imp-back').addEventListener('click', async () => {
                try { if (typeof api !== 'undefined') await api.post('/logout', {}); } catch (e) { /* توکن ممکن است قبلاً منقضی شده باشد */ }
                global.logout();
            });
        }
        return { actions: app.querySelector('#ui-actions') };
    }

    // بعد از loadCurrentUser() صدا بزنید تا نام کافه/نقش و منو با داده‌ی تازه به‌روز شود
    function refreshShell(user) {
        const cafe = document.getElementById('ui-cafe');
        if (!cafe) return;
        cafe.textContent = (user.cafe && user.cafe.name) || 'کافه';
        document.getElementById('ui-role').textContent = ROLE_LABELS[user.role] || user.role || '';
        document.getElementById('ui-nav').innerHTML = navHtml(user).toString();
        applyPermissions(document);
    }

    // تغییر عنوان و مسیر صفحه بدون بازسازی Shell (برای صفحاتی با چند تب)
    function setPage(title, crumbs) {
        const t = document.getElementById('ui-title');
        const c = document.getElementById('ui-crumb');
        if (t) t.textContent = title || '';
        if (c) c.textContent = (crumbs || []).join(' / ');
        if (title) document.title = title + ' - قهوه‌چیان';
    }

    // ارقام فارسی/عربی را به لاتین تبدیل می‌کند (برای تلفن و کد پیامک)
    function normalizeDigits(v) {
        return String(v == null ? '' : v)
            .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
            .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
    }
    // صفحه‌ی اول هر نقش بعد از ورود
    function homeFor(role) {
        if (role === 'warehouse_keeper') return 'manage.html#inventory';
        if (role === 'owner' || role === 'manager') return 'manage.html';
        return 'cashier.html';
    }
    // متن خطای API برای فرم‌های عمومی (ورود، ثبت‌نام، پرداخت)
    function errorText(err) {
        if (err && err.status === 429) return 'تعداد تلاش‌ها زیاد است؛ کمی بعد دوباره تلاش کنید.';
        const first = err && err.errors && Object.values(err.errors)[0];
        return (first && first[0]) || (err && err.message) || 'خطای ناشناخته';
    }

    applyTheme();

    global.UI = {
        esc, raw, html, can, applyPermissions, toast, dialog, confirm: confirmDialog,
        apiError, stateLoading, stateEmpty, stateError, mountShell, refreshShell, setPage, toggleTheme, normalizeDigits, homeFor, errorText,
        ROLE_LABELS, PERMISSIONS_BY_ROLE,
    };
})(window);