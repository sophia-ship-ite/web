// Global State & Router Setup
const routes = [
  { path: /^\/$/, view: renderHome },
  { path: /^\/musicals\/new$/, view: renderMusicalCreate },
  { path: /^\/musicals\/([^\/]+)$/, view: renderMusicalDetail, params: ['id'] },
  { path: /^\/musicals\/([^\/]+)\/edit$/, view: renderMusicalEdit, params: ['id'] },
  { path: /^\/reviews\/new$/, view: renderReviewCreate },
  { path: /^\/reviews\/([^\/]+)$/, view: renderReviewDetail, params: ['id'] },
  { path: /^\/reviews\/([^\/]+)\/edit$/, view: renderReviewEdit, params: ['id'] },
  { path: /^\/search$/, view: renderSearch }
];

let useServer = true;

// Detect repository name for subdirectories (GitHub Pages compatibility)
function getRepoName() {
  const pathname = window.location.pathname;
  if (window.location.hostname.endsWith('github.io')) {
    const parts = pathname.split('/');
    if (parts.length > 1 && parts[1]) {
      return '/' + parts[1];
    }
  }
  return '';
}

// Determine if we should use the server or browser LocalStorage
async function detectMode() {
  try {
    const res = await fetch('/api/stats');
    if (!res.ok) {
      useServer = false;
    }
  } catch {
    useServer = false;
  }
  console.log(`[Musical Archive] Operating Mode: ${useServer ? 'Server (SQLite)' : 'Client (LocalStorage Fallback)'}`);
}

// App initialization
window.addEventListener('DOMContentLoaded', async () => {
  // Detect if server is running
  await detectMode();

  // Restore path if redirected from 404.html (GitHub Pages)
  const searchParams = new URLSearchParams(window.location.search);
  const redirectPath = searchParams.get('p');
  const redirectSearch = searchParams.get('q');
  if (redirectPath) {
    let target = '/' + redirectPath;
    if (redirectSearch) {
      target += '?' + redirectSearch;
    }
    window.history.replaceState(null, null, target);
  }

  // Global Navigation click hijacking
  document.addEventListener('click', e => {
    const target = e.target.closest('a');
    if (target && target.href && target.href.startsWith(window.location.origin)) {
      e.preventDefault();
      const repoName = getRepoName();
      let path = target.pathname + target.search;
      // Strip repoName if navigating relatively
      if (repoName && path.startsWith(repoName)) {
        path = path.slice(repoName.length);
      }
      navigateTo(path);
    }
  });

  // Handle history travel
  window.addEventListener('popstate', router);

  // Initial routing
  router();
});

// Navigate helper
export function navigateTo(url) {
  const repoName = getRepoName();
  let targetUrl = url;
  if (repoName && !url.startsWith(repoName)) {
    targetUrl = repoName + (url.startsWith('/') ? '' : '/') + url;
  }
  window.history.pushState(null, null, targetUrl);
  router();
}

// Router matcher
async function router() {
  let pathname = window.location.pathname;
  const repoName = getRepoName();
  
  // Strip repository prefix in path routing if present
  if (repoName && pathname.startsWith(repoName)) {
    pathname = pathname.slice(repoName.length);
  }
  if (!pathname.startsWith('/')) {
    pathname = '/' + pathname;
  }

  const searchParams = new URLSearchParams(window.location.search);
  
  // Set active link in header
  updateActiveHeaderLink(pathname);

  // Find matching route
  let match = null;
  for (const route of routes) {
    const m = pathname.match(route.path);
    if (m) {
      match = {
        route,
        result: m
      };
      break;
    }
  }

  if (match) {
    const args = {};
    if (match.route.params) {
      match.route.params.forEach((paramName, idx) => {
        args[paramName] = match.result[idx + 1];
      });
    }
    // Render matched view
    try {
      await match.route.view(args, searchParams);
    } catch (err) {
      console.error('Error rendering page:', err);
      render404();
    }
  } else {
    // 404 Fallback
    render404();
  }
}

// Update active header styling
function updateActiveHeaderLink(pathname) {
  const homeLink = document.getElementById('nav-home');
  const searchLink = document.getElementById('nav-search-link');

  homeLink.classList.remove('active');
  searchLink.classList.remove('active');

  if (pathname === '/') {
    homeLink.classList.add('active');
  } else if (pathname === '/search') {
    searchLink.classList.add('active');
  }
}

// Global UI Spinners & Notifications
function showLoader() {
  document.getElementById('loading-spinner').style.display = 'flex';
}

function hideLoader() {
  document.getElementById('loading-spinner').style.display = 'none';
}

export function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `
    <span>${message}</span>
    <button class="toast-close">&times;</button>
  `;
  container.appendChild(toast);

  const closeBtn = toast.querySelector('.toast-close');
  const dismiss = () => {
    toast.classList.add('fade-out');
    toast.addEventListener('animationend', () => {
      toast.remove();
    });
  };

  closeBtn.onclick = dismiss;

  setTimeout(() => {
    if (toast.parentElement) dismiss();
  }, 3500);
}

// Global Confirm Modal Promise-based helper
export function confirmAction(title, bodyText) {
  return new Promise(resolve => {
    const modal = document.getElementById('confirm-modal');
    const titleEl = document.getElementById('confirm-modal-title');
    const bodyEl = document.getElementById('confirm-modal-body');
    const btnCancel = document.getElementById('confirm-modal-cancel');
    const btnOk = document.getElementById('confirm-modal-ok');

    titleEl.textContent = title;
    bodyEl.textContent = bodyText;
    modal.style.display = 'flex';

    const cleanup = () => {
      modal.style.display = 'none';
      btnOk.onclick = null;
      btnCancel.onclick = null;
    };

    btnOk.onclick = () => {
      cleanup();
      resolve(true);
    };
    btnCancel.onclick = () => {
      cleanup();
      resolve(false);
    };
  });
}

// LocalStorage Mock Database APIs
const localDb = {
  getMusicals: () => JSON.parse(localStorage.getItem('ma_musicals') || '[]'),
  setMusicals: (data) => localStorage.setItem('ma_musicals', JSON.stringify(data)),
  getReviews: () => JSON.parse(localStorage.getItem('ma_reviews') || '[]'),
  setReviews: (data) => localStorage.setItem('ma_reviews', JSON.stringify(data))
};

// LocalStorage in-browser API router (simulating SQL backend)
async function mockApiFetch(urlStr, options = {}) {
  await new Promise(resolve => setTimeout(resolve, 150)); // simulate network delay
  
  const url = new URL(urlStr, window.location.origin);
  const pathname = url.pathname;
  const searchParams = url.searchParams;
  const method = options.method || 'GET';
  const body = options.body ? JSON.parse(options.body) : null;

  // 1. GET /api/stats
  if (method === 'GET' && pathname === '/api/stats') {
    const musicals = localDb.getMusicals();
    const reviews = localDb.getReviews();
    const totalReviews = reviews.length;
    const avgRating = totalReviews > 0 ? (reviews.reduce((sum, r) => sum + r.rating, 0) / totalReviews) : 0;
    
    return {
      totalMusicals: musicals.length,
      totalReviews: totalReviews,
      averageRating: Math.round(avgRating * 100) / 100
    };
  }

  // 2. GET /api/search?q=
  if (method === 'GET' && pathname === '/api/search') {
    const q = (searchParams.get('q') || '').trim().toLowerCase();
    if (!q) return { musicals: [], reviews: [] };

    const musicals = localDb.getMusicals();
    const reviews = localDb.getReviews();

    const matchingMusicals = musicals.filter(m => m.title.toLowerCase().includes(q));
    const matchingReviews = reviews.filter(r => r.title.toLowerCase().includes(q) || r.content.toLowerCase().includes(q));

    const musicalResults = matchingMusicals.map(m => {
      const mReviews = reviews.filter(r => r.musicalId === m.id);
      const avg = mReviews.length > 0 ? (mReviews.reduce((sum, r) => sum + r.rating, 0) / mReviews.length) : 0;
      return {
        id: m.id,
        title: m.title,
        genre: m.genre,
        createdAt: m.createdAt,
        averageRating: Math.round(avg * 10) / 10,
        reviewCount: mReviews.length
      };
    }).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    const reviewResults = matchingReviews.map(r => {
      const m = musicals.find(item => item.id === r.musicalId);
      return {
        id: r.id,
        musicalId: r.musicalId,
        title: r.title,
        nickname: r.nickname,
        rating: r.rating,
        createdAt: r.createdAt,
        musicalTitle: m ? m.title : '삭제된 뮤지컬'
      };
    }).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    return {
      musicals: musicalResults,
      reviews: reviewResults
    };
  }

  // 3. GET /api/musicals
  if (method === 'GET' && pathname === '/api/musicals') {
    const sortBy = searchParams.get('sortBy') || 'createdAt';
    const musicals = localDb.getMusicals();
    const reviews = localDb.getReviews();

    const result = musicals.map(m => {
      const mReviews = reviews.filter(r => r.musicalId === m.id);
      const avg = mReviews.length > 0 ? (mReviews.reduce((sum, r) => sum + r.rating, 0) / mReviews.length) : 0;
      return {
        ...m,
        averageRating: Math.round(avg * 10) / 10,
        reviewCount: mReviews.length
      };
    });

    if (sortBy === 'rating') {
      result.sort((a, b) => b.averageRating - a.averageRating || new Date(b.createdAt) - new Date(a.createdAt));
    } else if (sortBy === 'reviews') {
      result.sort((a, b) => b.reviewCount - a.reviewCount || new Date(b.createdAt) - new Date(a.createdAt));
    } else {
      result.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }

    return result;
  }

  // 4. POST /api/musicals
  if (method === 'POST' && pathname === '/api/musicals') {
    const title = (body.title || '').trim();
    const genre = (body.genre || '').trim();
    const description = (body.description || '').trim();

    if (!title || !genre || !description) throw new Error('모든 필드를 입력해야 합니다.');
    if (title.length < 2 || title.length > 100) throw new Error('제목은 최소 2자, 최대 100자여야 합니다.');
    if (description.length < 20 || description.length > 3000) throw new Error('설명은 최소 20자, 최대 3000자여야 합니다.');
    
    const VALID_GENRES = ['창작 뮤지컬', '라이선스 뮤지컬', '로맨스', '드라마', '코미디', '판타지', '역사', '기타'];
    if (!VALID_GENRES.includes(genre)) throw new Error('올바르지 않은 장르입니다.');

    const musicals = localDb.getMusicals();
    if (musicals.some(m => m.title.toLowerCase() === title.toLowerCase())) {
      throw new Error('이미 등록된 뮤지컬 제목입니다.');
    }

    const escapeHtml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');

    const newMusical = {
      id: crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2, 15) + Date.now().toString(36),
      title: escapeHtml(title),
      genre: genre,
      description: escapeHtml(description),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    musicals.push(newMusical);
    localDb.setMusicals(musicals);
    return newMusical;
  }

  // 5. GET /api/musicals/:id
  const matchMusicalId = pathname.match(/^\/api\/musicals\/([^\/]+)$/);
  if (method === 'GET' && matchMusicalId) {
    const id = matchMusicalId[1];
    const musicals = localDb.getMusicals();
    const m = musicals.find(item => item.id === id);
    if (!m) throw new Error('해당 뮤지컬을 찾을 수 없습니다.');

    const reviews = localDb.getReviews();
    const mReviews = reviews.filter(r => r.musicalId === id);

    const sortBy = searchParams.get('sortBy') || 'createdAt';
    if (sortBy === 'ratingHigh') {
      mReviews.sort((a, b) => b.rating - a.rating || new Date(b.createdAt) - new Date(a.createdAt));
    } else if (sortBy === 'ratingLow') {
      mReviews.sort((a, b) => a.rating - b.rating || new Date(b.createdAt) - new Date(a.createdAt));
    } else {
      mReviews.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }

    const avg = mReviews.length > 0 ? (mReviews.reduce((sum, r) => sum + r.rating, 0) / mReviews.length) : 0;

    return {
      ...m,
      averageRating: Math.round(avg * 10) / 10,
      reviewCount: mReviews.length,
      reviews: mReviews
    };
  }

  // 6. PUT /api/musicals/:id
  if (method === 'PUT' && matchMusicalId) {
    const id = matchMusicalId[1];
    const title = (body.title || '').trim();
    const genre = (body.genre || '').trim();
    const description = (body.description || '').trim();

    if (!title || !genre || !description) throw new Error('모든 필드를 입력해야 합니다.');
    if (title.length < 2 || title.length > 100) throw new Error('제목은 최소 2자, 최대 100자여야 합니다.');
    if (description.length < 20 || description.length > 3000) throw new Error('설명은 최소 20자, 최대 3000자여야 합니다.');

    const musicals = localDb.getMusicals();
    const idx = musicals.findIndex(item => item.id === id);
    if (idx === -1) throw new Error('해당 뮤지컬을 찾을 수 없습니다.');

    if (musicals.some((item, i) => i !== idx && item.title.toLowerCase() === title.toLowerCase())) {
      throw new Error('이미 등록된 뮤지컬 제목입니다.');
    }

    const escapeHtml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');

    musicals[idx].title = escapeHtml(title);
    musicals[idx].genre = genre;
    musicals[idx].description = escapeHtml(description);
    musicals[idx].updatedAt = new Date().toISOString();

    localDb.setMusicals(musicals);
    return musicals[idx];
  }

  // 7. DELETE /api/musicals/:id
  if (method === 'DELETE' && matchMusicalId) {
    const id = matchMusicalId[1];
    const musicals = localDb.getMusicals();
    const filtered = musicals.filter(item => item.id !== id);
    if (filtered.length === musicals.length) throw new Error('해당 뮤지컬을 찾을 수 없습니다.');

    localDb.setMusicals(filtered);

    // Cascade delete reviews
    const reviews = localDb.getReviews();
    const filteredReviews = reviews.filter(r => r.musicalId !== id);
    localDb.setReviews(filteredReviews);

    return { success: true };
  }

  // 8. POST /api/reviews
  if (method === 'POST' && pathname === '/api/reviews') {
    const musicalId = (body.musicalId || '').trim();
    const nickname = (body.nickname || '').trim();
    const title = (body.title || '').trim();
    const content = (body.content || '').trim();
    const rating = parseFloat(body.rating);

    if (!musicalId || !nickname || !title || !content || isNaN(rating)) throw new Error('모든 필드를 입력해야 합니다.');
    if (nickname.length < 2 || nickname.length > 20) throw new Error('닉네임은 최소 2자, 최대 20자여야 합니다.');
    if (title.length < 2 || title.length > 50) throw new Error('후기 제목은 최소 2자, 최대 50자여야 합니다.');
    if (content.length < 20 || content.length > 3000) throw new Error('후기 내용은 최소 20자, 최대 3000자여야 합니다.');
    if (rating < 1.0 || rating > 5.0 || (rating * 2) % 1 !== 0) throw new Error('평점은 1.0에서 5.0 사이의 0.5 단위여야 합니다.');

    const musicals = localDb.getMusicals();
    const m = musicals.find(item => item.id === musicalId);
    if (!m) throw new Error('선택한 뮤지컬이 존재하지 않습니다.');

    const escapeHtml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');

    const newReview = {
      id: crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2, 15) + Date.now().toString(36),
      musicalId: musicalId,
      nickname: escapeHtml(nickname),
      title: escapeHtml(title),
      content: escapeHtml(content),
      rating: rating,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const reviews = localDb.getReviews();
    reviews.push(newReview);
    localDb.setReviews(reviews);
    return newReview;
  }

  // 9. GET /api/reviews/:id
  const matchReviewId = pathname.match(/^\/api\/reviews\/([^\/]+)$/);
  if (method === 'GET' && matchReviewId) {
    const id = matchReviewId[1];
    const reviews = localDb.getReviews();
    const r = reviews.find(item => item.id === id);
    if (!r) throw new Error('해당 후기를 찾을 수 없습니다.');

    const musicals = localDb.getMusicals();
    const m = musicals.find(item => item.id === r.musicalId);

    return {
      ...r,
      musicalTitle: m ? m.title : '삭제된 뮤지컬'
    };
  }

  // 10. PUT /api/reviews/:id
  if (method === 'PUT' && matchReviewId) {
    const id = matchReviewId[1];
    const title = (body.title || '').trim();
    const content = (body.content || '').trim();
    const rating = parseFloat(body.rating);

    if (!title || !content || isNaN(rating)) throw new Error('모든 필드를 입력해야 합니다.');
    if (title.length < 2 || title.length > 50) throw new Error('후기 제목은 최소 2자, 최대 50자여야 합니다.');
    if (content.length < 20 || content.length > 3000) throw new Error('후기 내용은 최소 20자, 최대 3000자여야 합니다.');
    if (rating < 1.0 || rating > 5.0 || (rating * 2) % 1 !== 0) throw new Error('평점은 1.0에서 5.0 사이의 0.5 단위여야 합니다.');

    const reviews = localDb.getReviews();
    const idx = reviews.findIndex(item => item.id === id);
    if (idx === -1) throw new Error('해당 후기를 찾을 수 없습니다.');

    const escapeHtml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');

    reviews[idx].title = escapeHtml(title);
    reviews[idx].content = escapeHtml(content);
    reviews[idx].rating = rating;
    reviews[idx].updatedAt = new Date().toISOString();

    localDb.setReviews(reviews);
    return reviews[idx];
  }

  // 11. DELETE /api/reviews/:id
  if (method === 'DELETE' && matchReviewId) {
    const id = matchReviewId[1];
    const reviews = localDb.getReviews();
    const filtered = reviews.filter(item => item.id !== id);
    if (filtered.length === reviews.length) throw new Error('해당 후기를 찾을 수 없습니다.');

    localDb.setReviews(filtered);
    return { success: true };
  }

  throw new Error('API를 찾을 수 없습니다.');
}

// Fetch helper with loader and centralized error parsing
async function apiFetch(url, options = {}) {
  showLoader();
  try {
    let data;
    if (useServer) {
      const response = await fetch(url, options);
      data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'API 요청 처리 중 오류가 발생했습니다.');
      }
    } else {
      data = await mockApiFetch(url, options);
    }
    return data;
  } catch (err) {
    showToast(err.message, 'error');
    throw err;
  } finally {
    hideLoader();
  }
}

// Date formatter
function formatDate(isoString) {
  if (!isoString) return '-';
  const d = new Date(isoString);
  if (isNaN(d.getTime())) return isoString;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const date = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${date} ${h}:${min}`;
}

// Render dynamic Stars UI for list & details (returns HTML string)
function renderStars(rating) {
  const r = parseFloat(rating);
  let starsHTML = '<div class="star-rating-display">';
  for (let i = 1; i <= 5; i++) {
    if (r >= i) {
      starsHTML += '★';
    } else if (r === i - 0.5) {
      starsHTML += `
        <span class="star-wrapper half-filled" style="font-size: 1.1em; display: inline-flex; width: 0.55em; overflow: hidden; position: relative;">
          <span class="star-half-left" style="position: absolute; left: 0;">★</span>
          <span class="star-half-right" style="visibility: hidden;">★</span>
        </span>
        <span style="font-size: 1.1em; display: inline-flex; width: 0.55em; overflow: hidden; color: var(--star-empty); margin-left: -0.2em; margin-right: 0.15em;">★</span>
      `;
    } else {
      starsHTML += '<span class="star-rating-display-empty">★</span>';
    }
  }
  starsHTML += ` <span style="color: var(--text); font-weight: 700; margin-left: 4px;">${r.toFixed(1)}</span></div>`;
  return starsHTML;
}

// Renders the 10-step rating selection component inside the target element
function setupStarRatingComponent(container, initialRating = 0.0, onSelect) {
  container.innerHTML = `
    <div class="stars">
      <div class="star-wrapper" data-star="1">
        ★
        <span class="star-half-left" data-val="0.5">★</span>
        <span class="star-half-right" data-val="1.0">★</span>
      </div>
      <div class="star-wrapper" data-star="2">
        ★
        <span class="star-half-left" data-val="1.5">★</span>
        <span class="star-half-right" data-val="2.0">★</span>
      </div>
      <div class="star-wrapper" data-star="3">
        ★
        <span class="star-half-left" data-val="2.5">★</span>
        <span class="star-half-right" data-val="3.0">★</span>
      </div>
      <div class="star-wrapper" data-star="4">
        ★
        <span class="star-half-left" data-val="3.5">★</span>
        <span class="star-half-right" data-val="4.0">★</span>
      </div>
      <div class="star-wrapper" data-star="5">
        ★
        <span class="star-half-left" data-val="4.5">★</span>
        <span class="star-half-right" data-val="5.0">★</span>
      </div>
    </div>
    <div class="rating-value-display">0.0</div>
  `;

  const starElements = container.querySelectorAll('.star-wrapper');
  const displayVal = container.querySelector('.rating-value-display');
  let currentVal = parseFloat(initialRating);

  function updateStars(val) {
    starElements.forEach(star => {
      const starIndex = parseInt(star.getAttribute('data-star'));
      star.classList.remove('filled', 'half-filled');
      if (val >= starIndex) {
        star.classList.add('filled');
      } else if (val === starIndex - 0.5) {
        star.classList.add('half-filled');
      }
    });
    displayVal.textContent = val > 0 ? val.toFixed(1) : '0.0';
  }

  // Set initial state
  updateStars(currentVal);

  // Add listeners
  container.querySelectorAll('[data-val]').forEach(half => {
    half.addEventListener('mouseover', e => {
      const val = parseFloat(e.target.getAttribute('data-val'));
      updateStars(val);
    });

    half.addEventListener('click', e => {
      currentVal = parseFloat(e.target.getAttribute('data-val'));
      updateStars(currentVal);
      if (onSelect) onSelect(currentVal);
    });
  });

  container.querySelector('.stars').addEventListener('mouseleave', () => {
    updateStars(currentVal);
  });
}

// ----------------------------------------------------
// VIEW RENDERING FUNCTIONS
// ----------------------------------------------------

// 1. HOME VIEW (/)
async function renderHome(args, searchParams) {
  const app = document.getElementById('app');
  app.innerHTML = '<div style="margin: 40px auto; text-align: center;"><div class="spinner"></div></div>';

  try {
    const stats = await apiFetch('/api/stats');
    
    // Get sort options
    const sortBy = localStorage.getItem('musicalSortBy') || 'createdAt';
    const musicals = await apiFetch(`/api/musicals?sortBy=${sortBy}`);

    app.innerHTML = `
      <!-- Stats Summary -->
      <div class="stats-banner">
        <div class="stat-card">
          <div class="stat-val" id="stats-musicals">${stats.totalMusicals}</div>
          <div class="stat-lbl">등록된 뮤지컬</div>
        </div>
        <div class="stat-card">
          <div class="stat-val" id="stats-reviews">${stats.totalReviews}</div>
          <div class="stat-lbl">작성된 후기</div>
        </div>
        <div class="stat-card">
          <div class="stat-val" id="stats-rating">${stats.averageRating > 0 ? stats.averageRating.toFixed(1) : '0.0'}</div>
          <div class="stat-lbl">전체 평균 평점</div>
        </div>
      </div>

      <!-- Quick Action Buttons -->
      <div class="home-actions">
        <a href="/musicals/new" class="btn btn-primary">🎭 새 뮤지컬 등록</a>
        <a href="/reviews/new" class="btn btn-outline">✏️ 새 후기 작성</a>
      </div>

      <!-- Search Banner -->
      <div class="search-container">
        <form class="search-form" id="home-search-form">
          <div class="search-input-wrapper">
            <input type="text" class="search-input" id="home-search-input" placeholder="뮤지컬 제목, 후기 제목, 또는 내용을 입력하세요..." required>
          </div>
          <button type="submit" class="btn btn-primary">검색</button>
        </form>
      </div>

      <!-- Musical List Section -->
      <div class="list-controls">
        <h2 class="list-title">작품 목록</h2>
        <select class="sort-select" id="musical-sort">
          <option value="createdAt" ${sortBy === 'createdAt' ? 'selected' : ''}>최신 등록순</option>
          <option value="rating" ${sortBy === 'rating' ? 'selected' : ''}>평점 높은 순</option>
          <option value="reviews" ${sortBy === 'reviews' ? 'selected' : ''}>후기 많은 순</option>
        </select>
      </div>

      <div class="grid grid-3" id="musical-grid">
        ${musicals.length === 0 ? `
          <div style="grid-column: 1 / -1;">
            <div class="empty-state">
              <span class="empty-icon">🎭</span>
              <p class="empty-text">등록된 뮤지컬이 없습니다. 첫 번째 작품을 등록해보세요.</p>
              <a href="/musicals/new" class="btn btn-primary btn-sm">뮤지컬 등록하기</a>
            </div>
          </div>
        ` : musicals.map(m => `
          <div class="card" data-id="${m.id}">
            <div class="card-genre">${m.genre}</div>
            <h3 class="card-title">
              <a href="/musicals/${m.id}">${m.title}</a>
            </h3>
            <p class="card-description">${m.description}</p>
            <div class="card-footer">
              <div class="card-stats">
                <span class="card-stat">
                  <span class="stat-icon-star">★</span>
                  <strong>${m.averageRating > 0 ? m.averageRating.toFixed(1) : '0.0'}</strong>
                </span>
                <span class="card-stat">
                  💬 ${m.reviewCount}개 후기
                </span>
              </div>
              <div>
                ${m.createdAt.substring(0, 10)}
              </div>
            </div>
          </div>
        `).join('')}
      </div>
    `;

    // Hook listeners
    document.getElementById('home-search-form').onsubmit = (e) => {
      e.preventDefault();
      const q = document.getElementById('home-search-input').value.trim();
      if (q) {
        navigateTo(`/search?q=${encodeURIComponent(q)}`);
      }
    };

    document.getElementById('musical-sort').onchange = (e) => {
      const val = e.target.value;
      localStorage.setItem('musicalSortBy', val);
      renderHome();
    };

  } catch (err) {
    app.innerHTML = '<div class="empty-state"><p>데이터를 조회하는 데 실패했습니다.</p></div>';
  }
}

// 2. MUSICAL CREATE VIEW (/musicals/new)
function renderMusicalCreate() {
  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="form-card">
      <h2 class="form-title">새 뮤지컬 등록</h2>
      <form id="musical-create-form" novalidate>
        <div class="form-group">
          <label class="form-label" for="m-title">작품 제목</label>
          <input type="text" class="form-control" id="m-title" placeholder="제목을 입력하세요 (2~100자)" required>
          <div class="text-danger" id="err-title" style="display:none;"></div>
        </div>

        <div class="form-group">
          <label class="form-label" for="m-genre">장르</label>
          <select class="form-control" id="m-genre" required>
            <option value="">장르를 선택하세요</option>
            <option value="창작 뮤지컬">창작 뮤지컬</option>
            <option value="라이선스 뮤지컬">라이선스 뮤지컬</option>
            <option value="로맨스">로맨스</option>
            <option value="드라마">드라마</option>
            <option value="코미디">코미디</option>
            <option value="판타지">판타지</option>
            <option value="역사">역사</option>
            <option value="기타">기타</option>
          </select>
          <div class="text-danger" id="err-genre" style="display:none;"></div>
        </div>

        <div class="form-group">
          <label class="form-label" for="m-description">작품 설명</label>
          <textarea class="form-control" id="m-description" placeholder="뮤지컬에 대한 설명을 적어주세요 (20~3000자)" required></textarea>
          <div class="text-danger" id="err-description" style="display:none;"></div>
        </div>

        <div class="form-actions">
          <a href="/" class="btn btn-outline">취소</a>
          <button type="submit" class="btn btn-primary">등록하기</button>
        </div>
      </form>
    </div>
  `;

  const form = document.getElementById('musical-create-form');
  form.onsubmit = async (e) => {
    e.preventDefault();

    // Reset error fields
    const errTitle = document.getElementById('err-title');
    const errGenre = document.getElementById('err-genre');
    const errDescription = document.getElementById('err-description');
    
    errTitle.style.display = 'none';
    errGenre.style.display = 'none';
    errDescription.style.display = 'none';

    const title = document.getElementById('m-title').value.trim();
    const genre = document.getElementById('m-genre').value.trim();
    const description = document.getElementById('m-description').value.trim();

    // Clientside Validation
    let isValid = true;
    if (!title || title.length < 2 || title.length > 100) {
      errTitle.textContent = '제목은 2자 이상, 100자 이하여야 합니다.';
      errTitle.style.display = 'block';
      isValid = false;
    }
    if (!genre) {
      errGenre.textContent = '장르를 선택해주세요.';
      errGenre.style.display = 'block';
      isValid = false;
    }
    if (!description || description.length < 20 || description.length > 3000) {
      errDescription.textContent = '설명은 최소 20자, 최대 3000자여야 합니다.';
      errDescription.style.display = 'block';
      isValid = false;
    }

    if (!isValid) return;

    try {
      const created = await apiFetch('/api/musicals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, genre, description })
      });
      
      showToast('새 뮤지컬 작품이 성공적으로 등록되었습니다.', 'success');
      navigateTo(`/musicals/${created.id}`);
    } catch (err) {
      // server validation error is displayed by apiFetch toast
    }
  };
}

// 3. MUSICAL DETAIL VIEW (/musicals/:id)
async function renderMusicalDetail(args) {
  const id = args.id;
  const app = document.getElementById('app');
  app.innerHTML = '<div style="margin: 40px auto; text-align: center;"><div class="spinner"></div></div>';

  try {
    const sortBy = localStorage.getItem('reviewSortBy') || 'createdAt';
    const m = await apiFetch(`/api/musicals/${id}?sortBy=${sortBy}`);

    app.innerHTML = `
      <!-- Musical Overview Banner -->
      <div class="detail-header">
        <div class="detail-title-row">
          <div>
            <span class="detail-genre">${m.genre}</span>
            <h2 class="detail-title">${m.title}</h2>
          </div>
          <div class="detail-actions">
            <a href="/musicals/${m.id}/edit" class="btn btn-outline btn-sm">수정</a>
            <button id="btn-delete-musical" class="btn btn-danger btn-sm">삭제</button>
          </div>
        </div>

        <div class="detail-meta-row">
          <div class="detail-meta-item">
            <span>평균 평점:</span>
            ${renderStars(m.averageRating)}
          </div>
          <div class="detail-meta-item">
            <span>작성된 후기:</span>
            <strong>${m.reviewCount}개</strong>
          </div>
          <div class="detail-meta-item">
            <span>등록일:</span>
            <span>${formatDate(m.createdAt)}</span>
          </div>
        </div>

        <div class="detail-description">
          <p>${m.description}</p>
        </div>
      </div>

      <!-- Reviews Section -->
      <div class="reviews-section">
        <div class="reviews-header">
          <h3 class="reviews-title">관람 후기 (${m.reviews.length})</h3>
          <div style="display: flex; gap: 12px; align-items: center;">
            <select class="sort-select" id="review-sort">
              <option value="createdAt" ${sortBy === 'createdAt' ? 'selected' : ''}>최신순</option>
              <option value="ratingHigh" ${sortBy === 'ratingHigh' ? 'selected' : ''}>평점 높은 순</option>
              <option value="ratingLow" ${sortBy === 'ratingLow' ? 'selected' : ''}>평점 낮은 순</option>
            </select>
            <a href="/reviews/new?musicalId=${m.id}" class="btn btn-primary btn-sm">✏️ 후기 남기기</a>
          </div>
        </div>

        <div class="review-list">
          ${m.reviews.length === 0 ? `
            <div class="empty-state">
              <span class="empty-icon">💬</span>
              <p class="empty-text">아직 작성된 후기가 없습니다. 첫 후기를 남겨보세요.</p>
              <a href="/reviews/new?musicalId=${m.id}" class="btn btn-primary btn-sm">첫 후기 작성하기</a>
            </div>
          ` : m.reviews.map(r => `
            <div class="review-card">
              <div class="review-card-header">
                <h4 class="review-card-title">
                  <a href="/reviews/${r.id}">${r.title}</a>
                </h4>
                <div>
                  ${renderStars(r.rating)}
                </div>
              </div>
              <div class="review-card-meta">
                <span>작성자: <strong>${r.nickname}</strong></span>
                <span>•</span>
                <span>작성일: ${formatDate(r.createdAt)}</span>
              </div>
              <p class="review-card-body">${r.content}</p>
            </div>
          `).join('')}
        </div>
      </div>
    `;

    // Hook listeners
    document.getElementById('btn-delete-musical').onclick = async () => {
      const confirmed = await confirmAction(
        '뮤지컬 삭제', 
        '이 뮤지컬과 모든 후기가 삭제됩니다. 계속하시겠습니까?'
      );
      if (confirmed) {
        try {
          await apiFetch(`/api/musicals/${id}`, { method: 'DELETE' });
          showToast('뮤지컬과 연관된 후기들이 모두 삭제되었습니다.', 'success');
          navigateTo('/');
        } catch (err) {}
      }
    };

    document.getElementById('review-sort').onchange = (e) => {
      const val = e.target.value;
      localStorage.setItem('reviewSortBy', val);
      renderMusicalDetail({ id });
    };

  } catch (err) {
    app.innerHTML = '<div class="empty-state"><p>데이터가 존재하지 않거나 가져오는 도중 오류가 발생했습니다.</p></div>';
  }
}

// 4. MUSICAL EDIT VIEW (/musicals/:id/edit)
async function renderMusicalEdit(args) {
  const id = args.id;
  const app = document.getElementById('app');
  app.innerHTML = '<div style="margin: 40px auto; text-align: center;"><div class="spinner"></div></div>';

  try {
    const m = await apiFetch(`/api/musicals/${id}`);

    app.innerHTML = `
      <div class="form-card">
        <h2 class="form-title">뮤지컬 수정</h2>
        <form id="musical-edit-form" novalidate>
          <div class="form-group">
            <label class="form-label" for="m-title">작품 제목</label>
            <input type="text" class="form-control" id="m-title" value="${m.title}" required>
            <div class="text-danger" id="err-title" style="display:none;"></div>
          </div>

          <div class="form-group">
            <label class="form-label" for="m-genre">장르</label>
            <select class="form-control" id="m-genre" required>
              <option value="창작 뮤지컬" ${m.genre === '창작 뮤지컬' ? 'selected' : ''}>창작 뮤지컬</option>
              <option value="라이선스 뮤지컬" ${m.genre === '라이선스 뮤지컬' ? 'selected' : ''}>라이선스 뮤지컬</option>
              <option value="로맨스" ${m.genre === '로맨스' ? 'selected' : ''}>로맨스</option>
              <option value="드라마" ${m.genre === '드라마' ? 'selected' : ''}>드라마</option>
              <option value="코미디" ${m.genre === '코미디' ? 'selected' : ''}>코미디</option>
              <option value="판타지" ${m.genre === '판타지' ? 'selected' : ''}>판타지</option>
              <option value="역사" ${m.genre === '역사' ? 'selected' : ''}>역사</option>
              <option value="기타" ${m.genre === '기타' ? 'selected' : ''}>기타</option>
            </select>
            <div class="text-danger" id="err-genre" style="display:none;"></div>
          </div>

          <div class="form-group">
            <label class="form-label" for="m-description">작품 설명</label>
            <textarea class="form-control" id="m-description" required>${m.description}</textarea>
            <div class="text-danger" id="err-description" style="display:none;"></div>
          </div>

          <div class="form-actions">
            <a href="/musicals/${m.id}" class="btn btn-outline">취소</a>
            <button type="submit" class="btn btn-primary">수정완료</button>
          </div>
        </form>
      </div>
    `;

    const form = document.getElementById('musical-edit-form');
    form.onsubmit = async (e) => {
      e.preventDefault();

      const errTitle = document.getElementById('err-title');
      const errGenre = document.getElementById('err-genre');
      const errDescription = document.getElementById('err-description');

      errTitle.style.display = 'none';
      errGenre.style.display = 'none';
      errDescription.style.display = 'none';

      const title = document.getElementById('m-title').value.trim();
      const genre = document.getElementById('m-genre').value.trim();
      const description = document.getElementById('m-description').value.trim();

      let isValid = true;
      if (!title || title.length < 2 || title.length > 100) {
        errTitle.textContent = '제목은 2자 이상, 100자 이하여야 합니다.';
        errTitle.style.display = 'block';
        isValid = false;
      }
      if (!genre) {
        errGenre.textContent = '장르를 선택해주세요.';
        errGenre.style.display = 'block';
        isValid = false;
      }
      if (!description || description.length < 20 || description.length > 3000) {
        errDescription.textContent = '설명은 최소 20자, 최대 3000자여야 합니다.';
        errDescription.style.display = 'block';
        isValid = false;
      }

      if (!isValid) return;

      try {
        await apiFetch(`/api/musicals/${id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title, genre, description })
        });
        showToast('작품 정보가 수정되었습니다.', 'success');
        navigateTo(`/musicals/${id}`);
      } catch (err) {}
    };

  } catch (err) {
    app.innerHTML = '<div class="empty-state"><p>수정할 뮤지컬 데이터를 불러오지 못했습니다.</p></div>';
  }
}

// 5. REVIEW CREATE VIEW (/reviews/new)
async function renderReviewCreate(args, searchParams) {
  const app = document.getElementById('app');
  app.innerHTML = '<div style="margin: 40px auto; text-align: center;"><div class="spinner"></div></div>';

  try {
    const musicals = await apiFetch('/api/musicals');

    if (musicals.length === 0) {
      app.innerHTML = `
        <div class="empty-state">
          <span class="empty-icon">⚠️</span>
          <p class="empty-text">등록된 뮤지컬이 있어야 후기를 남길 수 있습니다. 먼저 뮤지컬을 등록해주세요.</p>
          <a href="/musicals/new" class="btn btn-primary">뮤지컬 작품 등록하기</a>
        </div>
      `;
      return;
    }

    const preselectedId = searchParams.get('musicalId') || '';

    app.innerHTML = `
      <div class="form-card">
        <h2 class="form-title">관람 후기 작성</h2>
        <form id="review-create-form" novalidate>
          <div class="form-group">
            <label class="form-label" for="r-musical">뮤지컬 선택</label>
            <select class="form-control" id="r-musical" required>
              <option value="">뮤지컬을 선택해주세요</option>
              ${musicals.map(m => `
                <option value="${m.id}" ${m.id === preselectedId ? 'selected' : ''}>${m.title}</option>
              `).join('')}
            </select>
            <div class="text-danger" id="err-musical" style="display:none;"></div>
          </div>

          <div class="form-group">
            <label class="form-label" for="r-nickname">작성자 닉네임</label>
            <input type="text" class="form-control" id="r-nickname" placeholder="닉네임 입력 (2~20자)" required>
            <div class="text-danger" id="err-nickname" style="display:none;"></div>
          </div>

          <div class="form-group">
            <label class="form-label" for="r-title">후기 제목</label>
            <input type="text" class="form-control" id="r-title" placeholder="제목을 입력해주세요 (2~50자)" required>
            <div class="text-danger" id="err-title" style="display:none;"></div>
          </div>

          <div class="form-group">
            <label class="form-label">평점 선택 (★ 클릭 또는 드래그하여 0.5 단위 조절)</label>
            <div class="star-rating-container" id="star-rating-comp"></div>
            <div class="text-danger" id="err-rating" style="display:none;"></div>
          </div>

          <div class="form-group">
            <label class="form-label" for="r-content">상세 관람 후기</label>
            <textarea class="form-control" id="r-content" placeholder="공연 내용, 무대 연출, 배우 연기 등에 대한 후기를 20자 이상 적어주세요." required></textarea>
            <div class="text-danger" id="err-content" style="display:none;"></div>
          </div>

          <div class="form-actions">
            <a href="${preselectedId ? `/musicals/${preselectedId}` : '/'}" class="btn btn-outline">취소</a>
            <button type="submit" class="btn btn-primary">등록하기</button>
          </div>
        </form>
      </div>
    `;

    // Render interactive star component
    let userRating = 0.0;
    const starCompContainer = document.getElementById('star-rating-comp');
    setupStarRatingComponent(starCompContainer, 0.0, (val) => {
      userRating = val;
    });

    const form = document.getElementById('review-create-form');
    form.onsubmit = async (e) => {
      e.preventDefault();

      const errMusical = document.getElementById('err-musical');
      const errNickname = document.getElementById('err-nickname');
      const errTitle = document.getElementById('err-title');
      const errRating = document.getElementById('err-rating');
      const errContent = document.getElementById('err-content');

      errMusical.style.display = 'none';
      errNickname.style.display = 'none';
      errTitle.style.display = 'none';
      errRating.style.display = 'none';
      errContent.style.display = 'none';

      const musicalId = document.getElementById('r-musical').value;
      const nickname = document.getElementById('r-nickname').value.trim();
      const title = document.getElementById('r-title').value.trim();
      const content = document.getElementById('r-content').value.trim();

      let isValid = true;
      if (!musicalId) {
        errMusical.textContent = '뮤지컬 작품을 선택해주세요.';
        errMusical.style.display = 'block';
        isValid = false;
      }
      if (!nickname || nickname.length < 2 || nickname.length > 20) {
        errNickname.textContent = '닉네임은 2자 이상, 20자 이하여야 합니다.';
        errNickname.style.display = 'block';
        isValid = false;
      }
      if (!title || title.length < 2 || title.length > 50) {
        errTitle.textContent = '후기 제목은 2자 이상, 50자 이하여야 합니다.';
        errTitle.style.display = 'block';
        isValid = false;
      }
      if (userRating === 0) {
        errRating.textContent = '평점을 선택해주세요.';
        errRating.style.display = 'block';
        isValid = false;
      }
      if (!content || content.length < 20 || content.length > 3000) {
        errContent.textContent = '후기 내용은 최소 20자, 최대 3000자여야 합니다.';
        errContent.style.display = 'block';
        isValid = false;
      }

      if (!isValid) return;

      try {
        const createdReview = await apiFetch('/api/reviews', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ musicalId, nickname, title, content, rating: userRating })
        });
        showToast('관람 후기가 등록되었습니다.', 'success');
        navigateTo(`/reviews/${createdReview.id}`);
      } catch (err) {}
    };

  } catch (err) {
    app.innerHTML = '<div class="empty-state"><p>정보를 가져오는 데 실패했습니다.</p></div>';
  }
}

// 6. REVIEW DETAIL VIEW (/reviews/:id)
async function renderReviewDetail(args) {
  const id = args.id;
  const app = document.getElementById('app');
  app.innerHTML = '<div style="margin: 40px auto; text-align: center;"><div class="spinner"></div></div>';

  try {
    const r = await apiFetch(`/api/reviews/${id}`);

    app.innerHTML = `
      <div class="review-detail-card">
        <div class="review-detail-header">
          <h2 class="review-detail-title">${r.title}</h2>
          
          <div class="review-detail-meta">
            <div>작품: <strong><a href="/musicals/${r.musicalId}" class="logo-text" style="color: var(--primary); font-weight:700;">${r.musicalTitle}</a></strong></div>
            <span>•</span>
            <div>작성자: <strong>${r.nickname}</strong></div>
            <span>•</span>
            <div>평점:</div>
            ${renderStars(r.rating)}
          </div>
          
          <div class="review-detail-meta" style="margin-top: 10px; font-size: 0.8rem;">
            <span>등록일: ${formatDate(r.createdAt)}</span>
            ${r.updatedAt !== r.createdAt ? `<span>•</span><span>수정일: ${formatDate(r.updatedAt)}</span>` : ''}
          </div>
        </div>

        <div class="review-detail-content">
          <p>${r.content}</p>
        </div>

        <div class="form-actions" style="margin-top: 40px;">
          <a href="/musicals/${r.musicalId}" class="btn btn-outline">목록으로</a>
          <a href="/reviews/${r.id}/edit" class="btn btn-primary">수정</a>
          <button id="btn-delete-review" class="btn btn-danger">삭제</button>
        </div>
      </div>
    `;

    document.getElementById('btn-delete-review').onclick = async () => {
      const confirmed = await confirmAction('후기 삭제', '정말 삭제하시겠습니까?');
      if (confirmed) {
        try {
          await apiFetch(`/api/reviews/${id}`, { method: 'DELETE' });
          showToast('후기가 성공적으로 삭제되었습니다.', 'success');
          navigateTo(`/musicals/${r.musicalId}`);
        } catch (err) {}
      }
    };

  } catch (err) {
    app.innerHTML = '<div class="empty-state"><p>후기를 찾을 수 없거나 불러오는데 실패했습니다.</p></div>';
  }
}

// 7. REVIEW EDIT VIEW (/reviews/:id/edit)
async function renderReviewEdit(args) {
  const id = args.id;
  const app = document.getElementById('app');
  app.innerHTML = '<div style="margin: 40px auto; text-align: center;"><div class="spinner"></div></div>';

  try {
    const r = await apiFetch(`/api/reviews/${id}`);

    app.innerHTML = `
      <div class="form-card">
        <h2 class="form-title">후기 수정</h2>
        <form id="review-edit-form" novalidate>
          <div class="form-group">
            <label class="form-label">작품 정보</label>
            <input type="text" class="form-control" value="${r.musicalTitle}" disabled style="background-color:#e2e8f0;">
          </div>

          <div class="form-group">
            <label class="form-label">작성자</label>
            <input type="text" class="form-control" value="${r.nickname}" disabled style="background-color:#e2e8f0;">
          </div>

          <div class="form-group">
            <label class="form-label" for="r-title">후기 제목</label>
            <input type="text" class="form-control" id="r-title" value="${r.title}" required>
            <div class="text-danger" id="err-title" style="display:none;"></div>
          </div>

          <div class="form-group">
            <label class="form-label">평점 선택 (★ 클릭 또는 드래그하여 0.5 단위 조절)</label>
            <div class="star-rating-container" id="star-rating-comp"></div>
            <div class="text-danger" id="err-rating" style="display:none;"></div>
          </div>

          <div class="form-group">
            <label class="form-label" for="r-content">상세 관람 후기</label>
            <textarea class="form-control" id="r-content" required>${r.content}</textarea>
            <div class="text-danger" id="err-content" style="display:none;"></div>
          </div>

          <div class="form-actions">
            <a href="/reviews/${r.id}" class="btn btn-outline">취소</a>
            <button type="submit" class="btn btn-primary">수정완료</button>
          </div>
        </form>
      </div>
    `;

    // Render interactive star component
    let userRating = r.rating;
    const starCompContainer = document.getElementById('star-rating-comp');
    setupStarRatingComponent(starCompContainer, r.rating, (val) => {
      userRating = val;
    });

    const form = document.getElementById('review-edit-form');
    form.onsubmit = async (e) => {
      e.preventDefault();

      const errTitle = document.getElementById('err-title');
      const errRating = document.getElementById('err-rating');
      const errContent = document.getElementById('err-content');

      errTitle.style.display = 'none';
      errRating.style.display = 'none';
      errContent.style.display = 'none';

      const title = document.getElementById('r-title').value.trim();
      const content = document.getElementById('r-content').value.trim();

      let isValid = true;
      if (!title || title.length < 2 || title.length > 50) {
        errTitle.textContent = '후기 제목은 2자 이상, 50자 이하여야 합니다.';
        errTitle.style.display = 'block';
        isValid = false;
      }
      if (userRating === 0) {
        errRating.textContent = '평점을 선택해주세요.';
        errRating.style.display = 'block';
        isValid = false;
      }
      if (!content || content.length < 20 || content.length > 3000) {
        errContent.textContent = '후기 내용은 최소 20자, 최대 3000자여야 합니다.';
        errContent.style.display = 'block';
        isValid = false;
      }

      if (!isValid) return;

      try {
        await apiFetch(`/api/reviews/${id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title, content, rating: userRating })
        });
        showToast('후기가 수정되었습니다.', 'success');
        navigateTo(`/reviews/${id}`);
      } catch (err) {}
    };

  } catch (err) {
    app.innerHTML = '<div class="empty-state"><p>수정할 후기를 불러올 수 없거나 에러가 발생했습니다.</p></div>';
  }
}

// 8. SEARCH VIEW (/search)
async function renderSearch(args, searchParams) {
  const query = (searchParams.get('q') || '').trim();
  const app = document.getElementById('app');

  app.innerHTML = `
    <div class="search-container">
      <form class="search-form" id="search-page-form">
        <div class="search-input-wrapper">
          <input type="text" class="search-input" id="search-page-input" value="${query}" placeholder="뮤지컬 제목, 후기 제목, 또는 내용을 입력하세요..." required>
        </div>
        <button type="submit" class="btn btn-primary">검색</button>
      </form>
    </div>

    <div id="search-results-container">
      ${query ? '<div style="margin: 40px auto; text-align: center;"><div class="spinner"></div></div>' : `
        <div class="empty-state">
          <span class="empty-icon">🔍</span>
          <p class="empty-text">검색어를 입력하고 검색해보세요.</p>
        </div>
      `}
    </div>
  `;

  // Submit on search page form
  const searchForm = document.getElementById('search-page-form');
  searchForm.onsubmit = (e) => {
    e.preventDefault();
    const q = document.getElementById('search-page-input').value.trim();
    if (q) {
      navigateTo(`/search?q=${encodeURIComponent(q)}`);
    }
  };

  if (!query) return;

  try {
    const results = await apiFetch(`/api/search?q=${encodeURIComponent(query)}`);
    const resultsContainer = document.getElementById('search-results-container');

    const totalMusicalResults = results.musicals.length;
    const totalReviewResults = results.reviews.length;

    if (totalMusicalResults === 0 && totalReviewResults === 0) {
      resultsContainer.innerHTML = `
        <div class="empty-state">
          <span class="empty-icon">🤔</span>
          <p class="empty-text">"${query}"에 대한 검색 결과가 없습니다.</p>
        </div>
      `;
      return;
    }

    resultsContainer.innerHTML = `
      <!-- Musicals Section -->
      <div class="search-results-section">
        <h3 class="search-results-title">뮤지컬 검색 결과 (${totalMusicalResults})</h3>
        ${totalMusicalResults === 0 ? `
          <div class="empty-state" style="padding: 30px;">
            <p class="empty-text">검색된 뮤지컬이 없습니다.</p>
          </div>
        ` : `
          <div class="grid grid-2">
            ${results.musicals.map(m => `
              <div class="card">
                <div class="card-genre">${m.genre}</div>
                <h4 class="card-title">
                  <a href="/musicals/${m.id}">${m.title}</a>
                </h4>
                <div class="card-footer" style="border-top:none; padding-top:0;">
                  <div class="card-stats">
                    <span class="card-stat">★ <strong>${m.averageRating > 0 ? m.averageRating.toFixed(1) : '0.0'}</strong></span>
                    <span class="card-stat">💬 ${m.reviewCount}개 후기</span>
                  </div>
                </div>
              </div>
            `).join('')}
          </div>
        `}
      </div>

      <!-- Reviews Section -->
      <div class="search-results-section" style="margin-top: 40px;">
        <h3 class="search-results-title">후기 검색 결과 (${totalReviewResults})</h3>
        ${totalReviewResults === 0 ? `
          <div class="empty-state" style="padding: 30px;">
            <p class="empty-text">검색된 후기가 없습니다.</p>
          </div>
        ` : `
          <div class="review-list">
            ${results.reviews.map(r => `
              <div class="review-card">
                <div class="review-card-header">
                  <h4 class="review-card-title">
                    <a href="/reviews/${r.id}">${r.title}</a>
                  </h4>
                  <div>
                    ${renderStars(r.rating)}
                  </div>
                </div>
                <div class="review-card-meta">
                  <span>작품: <strong><a href="/musicals/${r.musicalId}" style="color:var(--primary);">${r.musicalTitle}</a></strong></span>
                  <span>•</span>
                  <span>작성자: <strong>${r.nickname}</strong></span>
                </div>
              </div>
            `).join('')}
          </div>
        `}
      </div>
    `;

  } catch (err) {
    document.getElementById('search-results-container').innerHTML = '<div class="empty-state"><p>검색 도중 에러가 발생했습니다.</p></div>';
  }
}

// 9. 404 VIEW
function render404() {
  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="empty-state">
      <span class="empty-icon">😢</span>
      <h2 style="font-size: 2rem; font-weight:800; color:var(--text); margin-bottom:8px;">404 Not Found</h2>
      <p class="empty-text">요청하신 페이지를 찾을 수 없거나 존재하지 않는 경로입니다.</p>
      <a href="/" class="btn btn-primary" style="margin-top: 16px;">홈으로 이동</a>
    </div>
  `;
}
