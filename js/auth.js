function saveAuth(token, user) {
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(user));
}

function getUser() {
    const user = localStorage.getItem('user');
    return user ? JSON.parse(user) : null;
}

function isLoggedIn() {
    return !!localStorage.getItem('token');
}

function logout() {
    // اگر مدیر مرکزی با «ورود به پنل کافه» آمده، خروج او را به داشبورد ادمین برمی‌گرداند
    const impersonating = !!localStorage.getItem('impersonation');
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    localStorage.removeItem('impersonation');
    window.location.href = impersonating ? 'admin/dashboard.html' : 'index.html';
}

function requireAuth() {
    if (!isLoggedIn()) {
        window.location.href = 'index.html';
    }
}

async function loadCurrentUser() {
    try {
        const user = await api.get('/me');
        localStorage.setItem('user', JSON.stringify(user));
        return user;
    } catch (err) {
        // فقط وقتی توکن واقعاً نامعتبر است خارج شو؛ خطای 500/شبکه نباید کاربر را بیرون بیندازد
        if (err && err.status === 401) {
            logout();
            return;
        }
        return getUser();
    }
}