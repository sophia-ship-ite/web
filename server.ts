import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';

// Setup file paths
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DB_PATH = path.join(__dirname, 'database.db');

// Initialize database
const db = new DatabaseSync(DB_PATH);

// Enable foreign key constraints
db.exec('PRAGMA foreign_keys = ON;');

// Create tables
db.exec(`
  CREATE TABLE IF NOT EXISTS musicals (
    id TEXT PRIMARY KEY,
    title TEXT UNIQUE NOT NULL,
    genre TEXT NOT NULL,
    description TEXT NOT NULL,
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  );
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS reviews (
    id TEXT PRIMARY KEY,
    musicalId TEXT NOT NULL,
    nickname TEXT NOT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    rating REAL NOT NULL,
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL,
    FOREIGN KEY (musicalId) REFERENCES musicals(id) ON DELETE CASCADE
  );
`);

// Valid genres
const VALID_GENRES = [
  '창작 뮤지컬',
  '라이선스 뮤지컬',
  '로맨스',
  '드라마',
  '코미디',
  '판타지',
  '역사',
  '기타'
];

// Helper to escape HTML for XSS prevention
function escapeHtml(text: string): string {
  if (typeof text !== 'string') return '';
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// Read body stream helper
function getBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
    });
    req.on('end', () => {
      resolve(body);
    });
    req.on('error', err => {
      reject(err);
    });
  });
}

// Get Content-Type based on extension
function getContentType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.html': return 'text/html; charset=utf-8';
    case '.css': return 'text/css; charset=utf-8';
    case '.js': return 'application/javascript; charset=utf-8';
    case '.json': return 'application/json; charset=utf-8';
    case '.png': return 'image/png';
    case '.jpg': return 'image/jpeg';
    case '.jpeg': return 'image/jpeg';
    case '.gif': return 'image/gif';
    case '.svg': return 'image/svg+xml';
    default: return 'application/octet-stream';
  }
}

// Standard JSON response helper
function sendJSON(res: http.ServerResponse, statusCode: number, data: any) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

// Server handler
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;
  const method = req.method || 'GET';

  // API Routes
  if (pathname.startsWith('/api/')) {
    try {
      // 1. GET /api/stats
      if (method === 'GET' && pathname === '/api/stats') {
        const statsMusical = db.prepare('SELECT COUNT(*) as count FROM musicals').get() as { count: number };
        const statsReview = db.prepare('SELECT COUNT(*) as count, COALESCE(AVG(rating), 0) as avgRating FROM reviews').get() as { count: number, avgRating: number };
        
        return sendJSON(res, 200, {
          totalMusicals: statsMusical.count,
          totalReviews: statsReview.count,
          averageRating: Math.round(statsReview.avgRating * 100) / 100
        });
      }

      // 2. GET /api/search?q=
      if (method === 'GET' && pathname === '/api/search') {
        const query = (url.searchParams.get('q') || '').trim();
        if (!query) {
          return sendJSON(res, 200, { musicals: [], reviews: [] });
        }

        const sqlLike = `%${query}%`;

        // Search Musicals (returns title, genre, averageRating, reviewCount)
        const musicalsSearch = db.prepare(`
          SELECT m.id, m.title, m.genre, m.createdAt,
                 COALESCE(AVG(r.rating), 0) as averageRating,
                 COUNT(r.id) as reviewCount
          FROM musicals m
          LEFT JOIN reviews r ON m.id = r.musicalId
          WHERE m.title LIKE ?
          GROUP BY m.id
          ORDER BY m.createdAt DESC
        `).all(sqlLike) as any[];

        // Search Reviews (returns review title, musical title, nickname, rating)
        const reviewsSearch = db.prepare(`
          SELECT r.id, r.musicalId, r.title, r.nickname, r.rating, r.createdAt,
                 m.title as musicalTitle
          FROM reviews r
          JOIN musicals m ON r.musicalId = m.id
          WHERE r.title LIKE ? OR r.content LIKE ?
          ORDER BY r.createdAt DESC
        `).all(sqlLike, sqlLike) as any[];

        return sendJSON(res, 200, {
          musicals: musicalsSearch,
          reviews: reviewsSearch
        });
      }

      // 3. GET /api/musicals
      if (method === 'GET' && pathname === '/api/musicals') {
        const sortBy = url.searchParams.get('sortBy') || 'createdAt';
        
        let orderByClause = 'm.createdAt DESC';
        if (sortBy === 'rating') {
          orderByClause = 'averageRating DESC, m.createdAt DESC';
        } else if (sortBy === 'reviews') {
          orderByClause = 'reviewCount DESC, m.createdAt DESC';
        }

        const query = `
          SELECT m.id, m.title, m.genre, m.description, m.createdAt, m.updatedAt,
                 COALESCE(AVG(r.rating), 0) as averageRating,
                 COUNT(r.id) as reviewCount
          FROM musicals m
          LEFT JOIN reviews r ON m.id = r.musicalId
          GROUP BY m.id
          ORDER BY ${orderByClause}
        `;

        const musicals = db.prepare(query).all() as any[];
        return sendJSON(res, 200, musicals);
      }

      // 4. POST /api/musicals
      if (method === 'POST' && pathname === '/api/musicals') {
        const bodyStr = await getBody(req);
        let body: any;
        try {
          body = JSON.parse(bodyStr);
        } catch {
          return sendJSON(res, 400, { error: '잘못된 요청 형식입니다. JSON 포맷이 필요합니다.' });
        }

        const title = (body.title || '').trim();
        const genre = (body.genre || '').trim();
        const description = (body.description || '').trim();

        // Validation
        if (!title || !genre || !description) {
          return sendJSON(res, 400, { error: '모든 필드를 입력해야 합니다.' });
        }
        if (title.length < 2 || title.length > 100) {
          return sendJSON(res, 400, { error: '제목은 최소 2자, 최대 100자여야 합니다.' });
        }
        if (description.length < 20 || description.length > 3000) {
          return sendJSON(res, 400, { error: '설명은 최소 20자, 최대 3000자여야 합니다.' });
        }
        if (!VALID_GENRES.includes(genre)) {
          return sendJSON(res, 400, { error: '올바르지 않은 장르입니다.' });
        }

        // Unique Title Check
        const existing = db.prepare('SELECT id FROM musicals WHERE title = ?').get(title);
        if (existing) {
          return sendJSON(res, 400, { error: '이미 등록된 뮤지컬 제목입니다.' });
        }

        const id = crypto.randomUUID();
        const now = new Date().toISOString();

        const escapedTitle = escapeHtml(title);
        const escapedDescription = escapeHtml(description);

        db.prepare(`
          INSERT INTO musicals (id, title, genre, description, createdAt, updatedAt)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(id, escapedTitle, genre, escapedDescription, now, now);

        const created = db.prepare('SELECT * FROM musicals WHERE id = ?').get(id);
        return sendJSON(res, 201, created);
      }

      // 5. GET /api/musicals/:id
      const matchMusicalId = pathname.match(/^\/api\/musicals\/([^\/]+)$/);
      if (method === 'GET' && matchMusicalId) {
        const id = matchMusicalId[1];
        const musical = db.prepare(`
          SELECT m.id, m.title, m.genre, m.description, m.createdAt, m.updatedAt,
                 COALESCE(AVG(r.rating), 0) as averageRating,
                 COUNT(r.id) as reviewCount
          FROM musicals m
          LEFT JOIN reviews r ON m.id = r.musicalId
          WHERE m.id = ?
          GROUP BY m.id
        `).get(id) as any;

        if (!musical || !musical.id) {
          return sendJSON(res, 404, { error: '해당 뮤지컬을 찾을 수 없습니다.' });
        }

        const sortBy = url.searchParams.get('sortBy') || 'createdAt';
        let orderByClause = 'createdAt DESC';
        if (sortBy === 'ratingHigh') {
          orderByClause = 'rating DESC, createdAt DESC';
        } else if (sortBy === 'ratingLow') {
          orderByClause = 'rating ASC, createdAt DESC';
        }

        const reviews = db.prepare(`
          SELECT id, nickname, title, content, rating, createdAt, updatedAt
          FROM reviews
          WHERE musicalId = ?
          ORDER BY ${orderByClause}
        `).all(id);

        musical.reviews = reviews;
        return sendJSON(res, 200, musical);
      }

      // 6. PUT /api/musicals/:id
      if (method === 'PUT' && matchMusicalId) {
        const id = matchMusicalId[1];
        
        const existingMusical = db.prepare('SELECT id FROM musicals WHERE id = ?').get(id);
        if (!existingMusical) {
          return sendJSON(res, 404, { error: '해당 뮤지컬을 찾을 수 없습니다.' });
        }

        const bodyStr = await getBody(req);
        let body: any;
        try {
          body = JSON.parse(bodyStr);
        } catch {
          return sendJSON(res, 400, { error: '잘못된 요청 형식입니다.' });
        }

        const title = (body.title || '').trim();
        const genre = (body.genre || '').trim();
        const description = (body.description || '').trim();

        // Validation
        if (!title || !genre || !description) {
          return sendJSON(res, 400, { error: '모든 필드를 입력해야 합니다.' });
        }
        if (title.length < 2 || title.length > 100) {
          return sendJSON(res, 400, { error: '제목은 최소 2자, 최대 100자여야 합니다.' });
        }
        if (description.length < 20 || description.length > 3000) {
          return sendJSON(res, 400, { error: '설명은 최소 20자, 최대 3000자여야 합니다.' });
        }
        if (!VALID_GENRES.includes(genre)) {
          return sendJSON(res, 400, { error: '올바르지 않은 장르입니다.' });
        }

        // Unique Title Check excluding current ID
        const duplicate = db.prepare('SELECT id FROM musicals WHERE title = ? AND id != ?').get(title, id);
        if (duplicate) {
          return sendJSON(res, 400, { error: '이미 등록된 뮤지컬 제목입니다.' });
        }

        const now = new Date().toISOString();
        const escapedTitle = escapeHtml(title);
        const escapedDescription = escapeHtml(description);

        db.prepare(`
          UPDATE musicals
          SET title = ?, genre = ?, description = ?, updatedAt = ?
          WHERE id = ?
        `).run(escapedTitle, genre, escapedDescription, now, id);

        const updated = db.prepare('SELECT * FROM musicals WHERE id = ?').get(id);
        return sendJSON(res, 200, updated);
      }

      // 7. DELETE /api/musicals/:id
      if (method === 'DELETE' && matchMusicalId) {
        const id = matchMusicalId[1];
        
        const existingMusical = db.prepare('SELECT id FROM musicals WHERE id = ?').get(id);
        if (!existingMusical) {
          return sendJSON(res, 404, { error: '해당 뮤지컬을 찾을 수 없습니다.' });
        }

        db.prepare('DELETE FROM musicals WHERE id = ?').run(id);
        return sendJSON(res, 200, { success: true });
      }

      // 8. POST /api/reviews
      if (method === 'POST' && pathname === '/api/reviews') {
        const bodyStr = await getBody(req);
        let body: any;
        try {
          body = JSON.parse(bodyStr);
        } catch {
          return sendJSON(res, 400, { error: '잘못된 요청 형식입니다.' });
        }

        const musicalId = (body.musicalId || '').trim();
        const nickname = (body.nickname || '').trim();
        const title = (body.title || '').trim();
        const content = (body.content || '').trim();
        const rating = parseFloat(body.rating);

        // Validation
        if (!musicalId || !nickname || !title || !content || isNaN(rating)) {
          return sendJSON(res, 400, { error: '모든 필드를 입력해야 합니다.' });
        }
        if (nickname.length < 2 || nickname.length > 20) {
          return sendJSON(res, 400, { error: '닉네임은 최소 2자, 최대 20자여야 합니다.' });
        }
        if (title.length < 2 || title.length > 50) {
          return sendJSON(res, 400, { error: '후기 제목은 최소 2자, 최대 50자여야 합니다.' });
        }
        if (content.length < 20 || content.length > 3000) {
          return sendJSON(res, 400, { error: '후기 내용은 최소 20자, 최대 3000자여야 합니다.' });
        }
        if (rating < 1.0 || rating > 5.0 || (rating * 2) % 1 !== 0) {
          return sendJSON(res, 400, { error: '평점은 1.0에서 5.0 사이의 0.5 단위여야 합니다.' });
        }

        // Check if musical exists
        const musical = db.prepare('SELECT id FROM musicals WHERE id = ?').get(musicalId);
        if (!musical) {
          return sendJSON(res, 400, { error: '선택한 뮤지컬이 존재하지 않습니다.' });
        }

        const id = crypto.randomUUID();
        const now = new Date().toISOString();

        const escapedNickname = escapeHtml(nickname);
        const escapedTitle = escapeHtml(title);
        const escapedContent = escapeHtml(content);

        db.prepare(`
          INSERT INTO reviews (id, musicalId, nickname, title, content, rating, createdAt, updatedAt)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).run(id, musicalId, escapedNickname, escapedTitle, escapedContent, rating, now, now);

        const created = db.prepare('SELECT * FROM reviews WHERE id = ?').get(id);
        return sendJSON(res, 201, created);
      }

      // 9. GET /api/reviews/:id
      const matchReviewId = pathname.match(/^\/api\/reviews\/([^\/]+)$/);
      if (method === 'GET' && matchReviewId) {
        const id = matchReviewId[1];
        const review = db.prepare(`
          SELECT r.id, r.musicalId, r.nickname, r.title, r.content, r.rating, r.createdAt, r.updatedAt,
                 m.title as musicalTitle
          FROM reviews r
          JOIN musicals m ON r.musicalId = m.id
          WHERE r.id = ?
        `).get(id);

        if (!review) {
          return sendJSON(res, 404, { error: '해당 후기를 찾을 수 없습니다.' });
        }

        return sendJSON(res, 200, review);
      }

      // 10. PUT /api/reviews/:id
      if (method === 'PUT' && matchReviewId) {
        const id = matchReviewId[1];

        const existingReview = db.prepare('SELECT id FROM reviews WHERE id = ?').get(id);
        if (!existingReview) {
          return sendJSON(res, 404, { error: '해당 후기를 찾을 수 없습니다.' });
        }

        const bodyStr = await getBody(req);
        let body: any;
        try {
          body = JSON.parse(bodyStr);
        } catch {
          return sendJSON(res, 400, { error: '잘못된 요청 형식입니다.' });
        }

        const title = (body.title || '').trim();
        const content = (body.content || '').trim();
        const rating = parseFloat(body.rating);

        // Validation
        if (!title || !content || isNaN(rating)) {
          return sendJSON(res, 400, { error: '모든 필드를 입력해야 합니다.' });
        }
        if (title.length < 2 || title.length > 50) {
          return sendJSON(res, 400, { error: '후기 제목은 최소 2자, 최대 50자여야 합니다.' });
        }
        if (content.length < 20 || content.length > 3000) {
          return sendJSON(res, 400, { error: '후기 내용은 최소 20자, 최대 3000자여야 합니다.' });
        }
        if (rating < 1.0 || rating > 5.0 || (rating * 2) % 1 !== 0) {
          return sendJSON(res, 400, { error: '평점은 1.0에서 5.0 사이의 0.5 단위여야 합니다.' });
        }

        const now = new Date().toISOString();
        const escapedTitle = escapeHtml(title);
        const escapedContent = escapeHtml(content);

        db.prepare(`
          UPDATE reviews
          SET title = ?, content = ?, rating = ?, updatedAt = ?
          WHERE id = ?
        `).run(escapedTitle, escapedContent, rating, now, id);

        const updated = db.prepare('SELECT * FROM reviews WHERE id = ?').get(id);
        return sendJSON(res, 200, updated);
      }

      // 11. DELETE /api/reviews/:id
      if (method === 'DELETE' && matchReviewId) {
        const id = matchReviewId[1];

        const existingReview = db.prepare('SELECT id FROM reviews WHERE id = ?').get(id);
        if (!existingReview) {
          return sendJSON(res, 404, { error: '해당 후기를 찾을 수 없습니다.' });
        }

        db.prepare('DELETE FROM reviews WHERE id = ?').run(id);
        return sendJSON(res, 200, { success: true });
      }

      // Fallback API 404
      return sendJSON(res, 404, { error: '요청한 API 엔드포인트를 찾을 수 없습니다.' });

    } catch (err: any) {
      console.error('API Error:', err);
      return sendJSON(res, 500, { error: '서버 내부 오류가 발생했습니다.', details: err.message });
    }
  }

  // Static Assets or SPA Routing
  try {
    let filePath = path.join(__dirname, 'public', pathname);

    // If SPA path (no extension), serve index.html
    const ext = path.extname(filePath);
    if (!ext) {
      filePath = path.join(__dirname, 'public', 'index.html');
    }

    // Verify file exists
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const contentType = getContentType(filePath);
      res.writeHead(200, { 'Content-Type': contentType });
      fs.createReadStream(filePath).pipe(res);
    } else {
      // Return a 404 page for missing static resources
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<h1>404 Not Found</h1><p>요청하신 파일을 찾을 수 없습니다.</p>');
    }
  } catch (err) {
    console.error('File Server Error:', err);
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Internal Server Error');
  }
});

const PORT = 3000;
server.listen(PORT, () => {
  console.log(`Server is running at http://localhost:${PORT}`);
});
