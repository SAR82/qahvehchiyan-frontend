const API_BASE_URL = 'https://127.0.0.1:5500';

async function apiRequest(endpoint, options = {}) {
    const token = localStorage.getItem('token');

    const headers = {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        ...options.headers,
    };

    if (token) {
        headers['Authorization'] = `Bearer ${token}`;
    }

    // برای آپلود فایل، مرورگر خودش Content-Type (با boundary) را می‌گذارد
    if (options.body instanceof FormData) {
        delete headers['Content-Type'];

    }

    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
        ...options,
        headers,
    });

    const data = await response.json().catch(() => null);

    if (!response.ok) {
        throw {
            status: response.status,
            message: data?.message || 'خطای ناشناخته',
            errors: data?.errors || null,
        };
    }

    return data;
}



const api = {
    get: (endpoint) => apiRequest(endpoint, { method: 'GET' }),
    post: (endpoint, body) => apiRequest(endpoint, { method: 'POST', body: JSON.stringify(body) }),
    upload: (endpoint, formData) => apiRequest(endpoint, { method: 'POST', body: formData }),
    put: (endpoint, body) => apiRequest(endpoint, { method: 'PUT', body: JSON.stringify(body) }),
    patch: (endpoint, body) => apiRequest(endpoint, { method: 'PATCH', body: JSON.stringify(body) }),
    delete: (endpoint) => apiRequest(endpoint, { method: 'DELETE' }),
};



async function adminApiRequest(endpoint, options = {}) {
    const token = localStorage.getItem('admin_token');

    const headers = {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        ...options.headers,
    };

    if (token) {
        headers['Authorization'] = `Bearer ${token}`;
    }

    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
        ...options,
        headers,
    });

    const data = await response.json().catch(() => null);

    if (!response.ok) {
        throw {
            status: response.status,
            message: data?.message || 'خطای ناشناخته',
            errors: data?.errors || null,
        };
    }

    return data;
}

const adminApi = {
    get: (endpoint) => adminApiRequest(endpoint, { method: 'GET' }),
    post: (endpoint, body) => adminApiRequest(endpoint, { method: 'POST', body: JSON.stringify(body) }),
    patch: (endpoint, body) => adminApiRequest(endpoint, { method: 'PATCH', body: JSON.stringify(body) }),
    delete: (endpoint) => adminApiRequest(endpoint, { method: 'DELETE' }),
};