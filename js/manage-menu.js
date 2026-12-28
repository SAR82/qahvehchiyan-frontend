/* manage-menu.js: تب «منو» (فقط manage.html)
 * پیش‌نمایش منوی عمومی کافه داخل پنل + لینک قابل کپی.
 * وابستگی‌ها: api.js، ui.js (UI). در manage.html: loadMenuTab() را هنگام باز شدن تب menu صدا بزن.
 */
(function () {
    const { html } = UI;
    let loaded = false;

    async function copy(text) {
        try { await navigator.clipboard.writeText(text); UI.toast('لینک کپی شد.', 'ok'); }
        catch (e) { window.prompt('این لینک را کپی کنید:', text); }
    }

    window.loadMenuTab = async function () {
        const box = document.getElementById('tab-menu');
        if (loaded) return;
        box.innerHTML = UI.stateLoading();
        try {
            const r = await api.get('/menu-link');
            // نام کافه با «-» به‌جای فاصله (تا در پیام‌رسان‌ها لینک نشکند)
            const key = r.name.trim().replace(/\s+/g, '-');
            const shown = `${location.origin}/menu.html?cafe=${key}`;                       // خوانا (فارسی)
            const link = `${location.origin}/menu.html?cafe=${encodeURIComponent(key)}`;    // کپی‌شونده
            box.innerHTML = html`
                <div class="ui-card">
                    <p class="cs-hint" style="margin:0 0 6px;">لینک منوی عمومی کافه‌ی «${r.name}»:</p>
                    <div dir="ltr" style="text-align:left; font-size:13px; word-break:break-all; padding:8px 10px; background:var(--ui-surface-2,#f6f1e7); border:1px solid var(--ui-border,#d8cdb8); border-radius:10px;">${shown}</div>
                    <div style="display:flex; gap:8px; margin-top:10px; flex-wrap:wrap;">
                        <button type="button" class="ui-btn" id="mnCopy">کپی لینک</button>
                        <a class="ui-btn ui-outline" id="mnOpen" href="${link}" target="_blank" rel="noopener" style="text-decoration:none;">باز کردن در تب جدید</a>
                    </div>
                    <p class="cs-hint" style="margin:10px 0 0;">فقط محصولاتی که «فعال» و «در منو» باشند نمایش داده می‌شوند. کافه باید تأیید شده باشد.</p>
                </div>
                <div class="ui-card">
                    <div class="ui-card-hd"><h2>پیش‌نمایش</h2></div>
                    <iframe src="menu.html?cafe=${encodeURIComponent(key)}" title="پیش‌نمایش منو"
                        style="display:block; width:100%; max-width:420px; height:680px; margin:0 auto; border:1px solid var(--ui-border,#d8cdb8); border-radius:14px; background:#fff;"></iframe>
                </div>`;
            document.getElementById('mnCopy').addEventListener('click', () => copy(link));
            loaded = true;
        } catch (err) {
            box.innerHTML = UI.stateError(err.message || 'دریافت لینک منو ناموفق بود.');
        }
    };
})();
