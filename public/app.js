let map, userMarker, carMarker, currentParking = null, watchId = null;
let token = localStorage.getItem('token');

function init() {
  map = L.map('map').setView([36.72, -4.42], 13);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(map);

  setupAuth();

  if (token) {
    showControls();
    loadCurrentParking();
    loadHistory();
  }
  startLocationWatch();
}

async function apiCall(endpoint, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(token && { Authorization: `Bearer ${token}` })
  };
  const res = await fetch(endpoint, { ...options, headers });
  const text = await res.text();
  if (!res.ok) {
    try {
      const data = JSON.parse(text);
      throw new Error(data.error || 'Error en la petición');
    } catch {
      throw new Error(text || 'Error en la petición');
    }
  }
  return text ? JSON.parse(text) : {};
}


function setupAuth() {
  document.getElementById('btn-login').onclick = login;
  document.getElementById('btn-logout').onclick = logout;
  document.getElementById('btn-park').onclick = parkCar;
  document.getElementById('btn-end').onclick = endParking;
  document.getElementById('btn-register').onclick = register;
}

async function login() {
  const username = document.getElementById('username').value;
  const password = document.getElementById('password').value;
  try {
    const data = await apiCall('/api/login', {
      method: 'POST',
      body: JSON.stringify({ username, password })
    });
    token = data.token;
    localStorage.setItem('token', token);
    showControls();
    loadCurrentParking();
    loadHistory();
  } catch (e) {
    alert(e.message);
  }
}

async function register() {
  const username = document.getElementById('username').value;
  const password = document.getElementById('password').value;
  try {
    const data = await apiCall('/api/register', {
      method: 'POST',
      body: JSON.stringify({ username, password })
    });
    token = data.token;
    localStorage.setItem('token', token);
    showControls();
    loadCurrentParking();
    loadHistory();
  } catch (e) {
    alert(e.message);
  }
}

function logout() {
  token = null;
  localStorage.removeItem('token');
  hideControls();
  if (carMarker) map.removeLayer(carMarker);
  currentParking = null;
}

function showControls() {
  document.getElementById('auth').style.display = 'none';
  document.getElementById('controls').style.display = 'block';
}

function hideControls() {
  document.getElementById('auth').style.display = 'block';
  document.getElementById('controls').style.display = 'none';
}

function startLocationWatch() {
  if (navigator.geolocation) {
    watchId = navigator.geolocation.watchPosition(
      position => {
        const { latitude, longitude } = position.coords;
        updateUserMarker(latitude, longitude);
        if (currentParking) updateDistanceTime(latitude, longitude);
      },
      error => {
        console.error('Error geolocalización:', error);
      },
      {
        enableHighAccuracy: false,
        timeout: 10000,
        maximumAge: 60000
      }
    );
  }
}

function updateUserMarker(lat, lng) {
  if (userMarker) map.removeLayer(userMarker);
  userMarker = L.marker([lat, lng], {
    icon: L.divIcon({ className: 'user-icon', html: '👤' })
  }).addTo(map);
  map.setView([lat, lng], 16);
}

function updateDistanceTime(userLat, userLng) {
  const distance = getDistance(userLat, userLng, currentParking.lat, currentParking.lng);
  const elapsed = Math.floor((Date.now() - currentParking.timestamp) / 1000 / 60);

  document.getElementById('distance').textContent =
    distance > 1000 ? (distance / 1000).toFixed(1) + ' km' : distance.toFixed(0) + ' m';
  document.getElementById('elapsed').textContent = elapsed + ' min';
}

function getDistance(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

async function loadCurrentParking() {
  try {
    if (token) {
      const parking = await apiCall('/api/parkings/current');
      if (parking && parking.id) currentParking = parking;
    } else {
      const local = localStorage.getItem('currentParking');
      if (local) currentParking = JSON.parse(local);
    }

    if (currentParking && currentParking.lat) {
      if (carMarker) map.removeLayer(carMarker);
      carMarker = L.marker([currentParking.lat, currentParking.lng], {
        icon: L.divIcon({ className: 'car-icon', html: '🚗' })
      }).addTo(map);
      map.setView([currentParking.lat, currentParking.lng], 16);
    }
  } catch (e) {
    console.log('No hay aparcamiento actual');
  }
}

function getPositionWithFallback() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      return resolve({ latitude: 36.7213, longitude: -4.4214 });
    }

    navigator.geolocation.getCurrentPosition(
      pos => resolve(pos.coords),
      err => {
        console.warn('Error geolocalización, usando posición por defecto:', err);
        resolve({ latitude: 36.7213, longitude: -4.4214 });
      },
      {
        enableHighAccuracy: false,
        timeout: 10000,
        maximumAge: 60000
      }
    );
  });
}

async function parkCar() {
  try {
    const { latitude, longitude } = await getPositionWithFallback();

    if (token) {
      currentParking = await apiCall('/api/parkings/current', {
        method: 'POST',
        body: JSON.stringify({ lat: latitude, lng: longitude })
      });
    } else {
      currentParking = {
        lat: latitude,
        lng: longitude,
        timestamp: Date.now(),
        endedAt: null 
      };
      const history = JSON.parse(localStorage.getItem('history') || '[]');
      history.unshift(currentParking);
      localStorage.setItem('history', JSON.stringify(history));
    }

    localStorage.setItem('currentParking', JSON.stringify(currentParking));

    if (carMarker) map.removeLayer(carMarker);
    carMarker = L.marker([latitude, longitude], {
      icon: L.divIcon({ className: 'car-icon', html: '🚗' })
    }).addTo(map);

    alert('🚗 ¡Aparcamiento guardado!');
  } catch (e) {
    alert('Error: ' + e.message);
  }
}


async function endParking() {
  try {
    if (token) {
      await apiCall('/api/parkings/current/end', { method: 'POST' });
    } else {
      let history = JSON.parse(localStorage.getItem('history') || '[]');
      if (history.length > 0 && !history[0].endedAt) {
        history[0].endedAt = Date.now();
        localStorage.setItem('history', JSON.stringify(history));
      }
    }

    currentParking = null;
    localStorage.removeItem('currentParking');

    if (carMarker) map.removeLayer(carMarker);
    document.getElementById('distance').textContent = '-';
    document.getElementById('elapsed').textContent = '-';
    alert('✅ Aparcamiento finalizado');

    loadHistory();
  } catch (e) {
    alert('Error: ' + e.message);
  }
}



async function loadHistory() {
 try {
    let history = [];
    if (token) {
      history = await apiCall('/api/parkings/history');
    } else {
      history = JSON.parse(localStorage.getItem('history') || '[]');
    }

    const list = document.getElementById('history-list');
    list.innerHTML = '';

    history.forEach(p => {
      const ts = p.timestamp || Date.now();
      const startDate = new Date(ts);
      const lat = p.lat;
      const lng = p.lng;

      const li = document.createElement('li');
      li.classList.add('history-item');

      const startStr = startDate.toLocaleString('es-ES', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });

      let endStr = '';
      let durationStr = '';
      if (p.endedAt) {
        const endDate = new Date(p.endedAt);
        endStr = endDate.toLocaleTimeString('es-ES', {
          hour: '2-digit',
          minute: '2-digit'
        });
        const minutes = Math.max(
          1,
          Math.round((p.endedAt - ts) / 60000)
        );
        durationStr = `${minutes} min`;
      }

      li.innerHTML = `
        <div><strong>${startStr}</strong>${endStr ? ' – ' + endStr : ''}</div>
        ${durationStr ? `<div>Duración: ${durationStr}</div>` : ''}
        <div>Ubicación: ${lat.toFixed(4)}, ${lng.toFixed(4)}</div>
      `;

      list.appendChild(li);
    });
  } catch (e) {
    console.log('No hay historial');
  }
}

setInterval(() => {
  if (token) loadHistory();
}, 30000);

document.addEventListener('DOMContentLoaded', init);

