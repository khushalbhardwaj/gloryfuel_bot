const fetch = require('node-fetch');

const PROXY_BASE = 'https://gloryfuel.fun/api/proxy';
const WASMER_BASE = 'https://eduvibe-nt-api.wasmer.app';

function proxyHeaders() {
  const h = { 'Content-Type': 'application/json' };
  if (process.env.API_KEY) h['x-api-key'] = process.env.API_KEY;
  return h;
}

async function getBatches() {
  const res = await fetch(`${PROXY_BASE}?endpoint=/course/all-course`, {
    method: 'POST',
    headers: proxyHeaders(),
    body: JSON.stringify({
      view_type: '0', cat_id: '0', cat_parent_id: '0',
      page: '1', keyword: '', limit: '200',
      is_free: '0', is_trending: '0'
    })
  });
  const json = await res.json();
  if (!json.success || !json.data) return [];
  const layout = json.data.find(d => d.layout_type === 'course_list_layout');
  return layout ? layout.list : [];
}

async function getSubjects(batchId) {
  const res = await fetch(`${PROXY_BASE}?endpoint=/course/all-content`, {
    method: 'POST',
    headers: proxyHeaders(),
    body: JSON.stringify({
      course_id: batchId, folder_id: '0',
      parent_course_id: batchId, page: '1'
    })
  });
  const json = await res.json();
  return json.data || [];
}

async function getFolderContent(batchId, folderId) {
  const res = await fetch(`${PROXY_BASE}?endpoint=/course/all-content`, {
    method: 'POST',
    headers: proxyHeaders(),
    body: JSON.stringify({
      course_id: batchId, folder_id: folderId,
      parent_course_id: batchId, page: '1'
    })
  });
  const json = await res.json();
  return json.data || [];
}

async function getMediaUrl(contentId, courseId) {
  try {
    const res = await fetch(
      `${WASMER_BASE}/content-details?content_id=${contentId}&course_id=${courseId}`
    );
    const text = await res.text();
    const json = JSON.parse(text);
    return json && json.success ? json.data : null;
  } catch {
    return null;
  }
}

module.exports = { getBatches, getSubjects, getFolderContent, getMediaUrl };
