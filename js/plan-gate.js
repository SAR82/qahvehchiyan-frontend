/*
 * plan-gate.js: قفل بخش‌های خارج از پلن در ظاهر سایت (manage.html و cashier.html).
 * محدودیت واقعی در سرور است؛ این فایل فقط راهنمای کاربر است.
 * وابستگی: api.js، ui.js. بعد از ui.js لود شود.
 */
(function (global) {
    const TAB_FEATURE = { inventory: 'inventory', finance: 'accounting', menu: 'menu_online', ai: 'ai' };
    let info = null;

    const has = f => !info || !Array.isArray(info.features) || info.features.includes(f);

    // تب مالی، کدهای تخفیف را هم دارد
    const tabOpen = tab => !TAB_FEATURE[tab] || has(TAB_FEATURE[tab]) || (tab === 'finance' && has('discounts'));

    function markNav() {
        document.querySelectorAll('#ui-nav a.ui-nav').forEach(a => {
            const tab = (a.getAttribute('href') || '').split('#')[1];
            if (tab && !tabOpen(tab) && !a.querySelector('[data-lock]')) {
                const s = document.createElement('span');
                s.dataset.lock = '';
                s.textContent = ' 🔒';
                s.title = 'در پلن شما نیست';
                a.appendChild(s);
            }
        });
    }

    // کارت «ارتقای پلن» به جای محتوای تب؛ true یعنی تب قفل است
    function blockTab(tab) {
        document.querySelectorAll('[data-plan-lock]').forEach(x => x.remove());
        const box = document.getElementById('tab-' + tab);
        if (!box || tabOpen(tab)) return false;
        box.style.display = 'none';
        const role = ((typeof getUser === 'function' && getUser()) || {}).role;
        const card = document.createElement('div');
        card.className = 'ui-card';
        card.dataset.planLock = '';
        card.innerHTML = '<div class="ui-state"><b>🔒 این بخش در پلن فعلی شما نیست</b><small></small></div>';
        card.querySelector('small').textContent = role === 'owner'
            ? 'برای استفاده، پلن اشتراک را ارتقا دهید.' : 'برای استفاده، از مالک کافه بخواهید پلن را ارتقا دهد.';
        if (role === 'owner') {
            const a = document.createElement('a');
            a.className = 'ui-btn';
            a.href = 'subscribe.html';
            a.textContent = 'دیدن پلن‌ها';
            card.firstChild.appendChild(a);
        }
        box.parentNode.insertBefore(card, box);
        return true;
    }

    const ready = api.get('/subscription-status')
        .then(s => { info = s && s.has_active_subscription ? s : null; })
        .catch(() => { info = null; })
        .then(() => {
            markNav();
            const nav = document.getElementById('ui-nav');
            if (nav) new MutationObserver(markNav).observe(nav, { childList: true });
        });

    global.PlanGate = { ready, has, blockTab };
})(window);
