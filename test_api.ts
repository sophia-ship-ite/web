// Automated integration test for Musical Archive API endpoints
const BASE_URL = 'http://localhost:3000/api';

async function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`Assertion Failed: ${message}`);
  }
  console.log(`✓ Pass: ${message}`);
}

async function runTests() {
  console.log('--- Starting Integration Tests ---');

  let musicalId = '';
  let reviewId = '';
  const testTitle = `Test Musical ${Date.now()}`;

  // 1. Test POST /api/musicals (Create)
  try {
    const res = await fetch(`${BASE_URL}/musicals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: testTitle,
        genre: '창작 뮤지컬',
        description: '이것은 테스트 설명입니다. 글자수 제한 20자를 충분히 넘겨야 합니다.'
      })
    });
    const data = await res.json();
    assert(res.status === 201, 'POST /api/musicals returns 201 Created');
    assert(data.title === testTitle, 'Title matches input');
    assert(data.genre === '창작 뮤지컬', 'Genre matches input');
    assert(!!data.id, 'ID is generated');
    musicalId = data.id;
  } catch (err: any) {
    console.error('Test 1 failed:', err.message);
    process.exit(1);
  }

  // 2. Test POST /api/musicals Duplicate Title (Validation)
  try {
    const res = await fetch(`${BASE_URL}/musicals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: testTitle,
        genre: '드라마',
        description: '이것은 중복 타이틀 검사용 설명입니다. 20자 이상입니다.'
      })
    });
    const data = await res.json();
    assert(res.status === 400, 'POST /api/musicals with duplicate title returns 400 Bad Request');
    assert(data.error === '이미 등록된 뮤지컬 제목입니다.', 'Duplicate title error message is correct');
  } catch (err: any) {
    console.error('Test 2 failed:', err.message);
    process.exit(1);
  }

  // 3. Test GET /api/musicals (Read List)
  try {
    const res = await fetch(`${BASE_URL}/musicals`);
    const data = await res.json() as any[];
    assert(res.status === 200, 'GET /api/musicals returns 200 OK');
    const found = data.find(m => m.id === musicalId);
    assert(!!found, 'Created musical is present in list');
    assert(found.reviewCount === 0, 'Initial reviewCount is 0');
    assert(found.averageRating === 0, 'Initial averageRating is 0');
  } catch (err: any) {
    console.error('Test 3 failed:', err.message);
    process.exit(1);
  }

  // 4. Test POST /api/reviews (Create Review)
  try {
    const res = await fetch(`${BASE_URL}/reviews`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        musicalId: musicalId,
        nickname: '테스터',
        title: '정말 훌륭한 공연!',
        content: '배우들의 가창력과 오케스트라 연주가 정말 감동적이었습니다. 강력히 추천합니다.',
        rating: 4.5
      })
    });
    const data = await res.json();
    assert(res.status === 201, 'POST /api/reviews returns 201 Created');
    assert(data.nickname === '테스터', 'Nickname matches');
    assert(data.rating === 4.5, 'Rating matches');
    assert(!!data.id, 'Review ID is generated');
    reviewId = data.id;
  } catch (err: any) {
    console.error('Test 4 failed:', err.message);
    process.exit(1);
  }

  // 5. Test POST /api/reviews Validation Range
  try {
    const res = await fetch(`${BASE_URL}/reviews`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        musicalId: musicalId,
        nickname: '테스터',
        title: '별점오류',
        content: '배우들의 가창력과 오케스트라 연주가 정말 감동적이었습니다. 강력히 추천합니다.',
        rating: 4.7 // invalid step, must be 0.5 step
      })
    });
    const data = await res.json();
    assert(res.status === 400, 'POST /api/reviews with invalid rating returns 400 Bad Request');
    assert(data.error === '평점은 1.0에서 5.0 사이의 0.5 단위여야 합니다.', 'Error message matches rating range rules');
  } catch (err: any) {
    console.error('Test 5 failed:', err.message);
    process.exit(1);
  }

  // 6. Test GET /api/stats (Stats update)
  try {
    const res = await fetch(`${BASE_URL}/stats`);
    const data = await res.json();
    assert(res.status === 200, 'GET /api/stats returns 200 OK');
    assert(data.totalReviews >= 1, 'Total reviews count is updated');
    assert(data.averageRating > 0, 'Average rating is updated');
  } catch (err: any) {
    console.error('Test 6 failed:', err.message);
    process.exit(1);
  }

  // 7. Test GET /api/search (Search query)
  try {
    const res = await fetch(`${BASE_URL}/search?q=Test`);
    const data = await res.json();
    assert(res.status === 200, 'GET /api/search returns 200 OK');
    assert(data.musicals.length >= 1, 'Finds musical matching "Test"');
    const foundMusical = data.musicals.find((m: any) => m.id === musicalId);
    assert(foundMusical.averageRating === 4.5, 'Search results returns calculated average rating');
    assert(foundMusical.reviewCount === 1, 'Search results returns calculated review count');
  } catch (err: any) {
    console.error('Test 7 failed:', err.message);
    process.exit(1);
  }

  // 8. Test PUT /api/reviews/:id (Edit Review)
  try {
    const res = await fetch(`${BASE_URL}/reviews/${reviewId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: '수정된 후기 제목',
        content: '수정된 공연 관람 후기 내용입니다. 최소 20자 조건을 충족해야 합니다.',
        rating: 5.0
      })
    });
    const data = await res.json();
    assert(res.status === 200, 'PUT /api/reviews/:id returns 200 OK');
    assert(data.title === '수정된 후기 제목', 'Title is updated');
    assert(data.rating === 5.0, 'Rating is updated to 5.0');
  } catch (err: any) {
    console.error('Test 8 failed:', err.message);
    process.exit(1);
  }

  // 9. Test GET /api/musicals/:id (Verify updated averageRating)
  try {
    const res = await fetch(`${BASE_URL}/musicals/${musicalId}`);
    const data = await res.json();
    assert(res.status === 200, 'GET /api/musicals/:id returns 200 OK');
    assert(data.averageRating === 5.0, 'Musical average rating updated to 5.0');
    assert(data.reviews.length === 1, 'Review is retrieved inside musical details');
    assert(data.reviews[0].title === '수정된 후기 제목', 'Review details match update');
  } catch (err: any) {
    console.error('Test 9 failed:', err.message);
    process.exit(1);
  }

  // 10. Test DELETE /api/reviews/:id (Delete Review)
  try {
    const res = await fetch(`${BASE_URL}/reviews/${reviewId}`, {
      method: 'DELETE'
    });
    const data = await res.json();
    assert(res.status === 200, 'DELETE /api/reviews/:id returns 200 OK');
    assert(data.success === true, 'Returns success flag');
  } catch (err: any) {
    console.error('Test 10 failed:', err.message);
    process.exit(1);
  }

  // 11. Test DELETE /api/musicals/:id (Delete Musical)
  try {
    const res = await fetch(`${BASE_URL}/musicals/${musicalId}`, {
      method: 'DELETE'
    });
    const data = await res.json();
    assert(res.status === 200, 'DELETE /api/musicals/:id returns 200 OK');
    assert(data.success === true, 'Returns success flag');
  } catch (err: any) {
    console.error('Test 11 failed:', err.message);
    process.exit(1);
  }

  console.log('--- All Integration Tests Completed Successfully! ---');
}

runTests();
