function saveAdminAuth(token, admin) {
    localStorage.setItem('admin_token', token);
    localStorage.setItem('admin_user', JSON.stringify(admin));
}

function getAdmin() {
    const admin = localStorage.getItem('admin_user');
    return admin ? JSON.parse(admin) : null;
}

function isAdminLoggedIn() {
    return !!localStorage.getItem('admin_token');
}

function adminLogout() {
    localStorage.removeItem('admin_token');
    localStorage.removeItem('admin_user');
    window.location.href = 'login.html';
}

function requireAdminAuth() {
    if (!isAdminLoggedIn()) {
        window.location.href = 'login.html';
    }
}