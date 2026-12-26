const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');
const { MongoClient, ObjectId } = require('mongodb'); // the only package we need

const PORT = 3000;
const MONGO_URL = process.env.MONGO_URL || 'mongodb://127.0.0.1:27017';
const DB_NAME = 'notesDB';
const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_BODY = 1e6; // about 1 MB

const STATIC_FILES = {
  '/': ['index.html', 'text/html'],
  '/index.html': ['index.html', 'text/html'],
  '/style.css': ['style.css', 'text/css'],
  '/script.js': ['script.js', 'application/javascript'],
};

const client = new MongoClient(MONGO_URL, { serverSelectionTimeoutMS: 5000 });
let notes; // the MongoDB collection, set when the server starts

function send(res, status, type, body) {
  res.writeHead(status, { 'Content-Type': `${type}; charset=utf-8` });
  res.end(body);
}

const sendJson = (res, status, data) =>
  send(res, status, 'application/json', JSON.stringify(data));

// Assemble the request chunks into one string
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size <= MAX_BODY) chunks.push(chunk);
    });
    req.on('end', () => {
      if (size > MAX_BODY) return reject(Object.assign(new Error('Note is too large'), { status: 413 }));
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', reject);
  });
}

async function getNotes(res) {
  const all = await notes.find().sort({ createdAt: 1 }).toArray();
  sendJson(res, 200, all);
}

async function createNote(req, res) {
  const body = await readBody(req);

  let data;
  try {
    data = JSON.parse(body);
  } catch {
    return sendJson(res, 400, { error: 'Invalid JSON' });
  }

  const title = typeof data?.title === 'string' ? data.title.trim() : '';
  const content = typeof data?.content === 'string' ? data.content.trim() : '';
  if (!title || !content) {
    return sendJson(res, 400, { error: 'Title and content are required' });
  }

  const note = { title, content, createdAt: new Date() };
  const result = await notes.insertOne(note); // MongoDB creates the _id
  sendJson(res, 201, { _id: result.insertedId, ...note });
}

async function deleteNote(res, id) {
  if (!id || !/^[a-f\d]{24}$/i.test(id)) {
    return sendJson(res, 400, { error: 'A valid note id is required' });
  }

  const result = await notes.deleteOne({ _id: new ObjectId(id) });
  if (result.deletedCount === 0) return sendJson(res, 404, { error: 'Note not found' });
  sendJson(res, 200, { message: 'Note deleted' });
}

async function handleRequest(req, res) {
  const { pathname, searchParams } = new URL(req.url, `http://localhost:${PORT}`);
  const { method } = req;

  if (pathname === '/api/notes') {
    if (method === 'GET') return getNotes(res);
    if (method === 'POST') return createNote(req, res);
    if (method === 'DELETE') return deleteNote(res, searchParams.get('id'));
  }

  if (method === 'GET' && Object.hasOwn(STATIC_FILES, pathname)) {
    const [file, type] = STATIC_FILES[pathname];
    const content = await fs.promises.readFile(path.join(PUBLIC_DIR, file));
    return send(res, 200, type, content);
  }

  send(res, 404, 'text/html', '<h1>404 Not Found</h1><p>Sorry, this page does not exist. <a href="/">Back to my notes</a></p>');
}

const server = http.createServer((req, res) => {
  handleRequest(req, res).catch((err) => {
    console.error(err);
    sendJson(res, err.status || 500, { error: err.status ? err.message : 'Server error' });
  });
});

// Connect to MongoDB first, then accept requests
async function start() {
  try {
    await client.connect();
  } catch (err) {
    console.error('Could not connect to MongoDB. Is it running?');
    console.error(err.message);
    process.exit(1);
  }
  notes = client.db(DB_NAME).collection('notes');
  console.log(`Connected to MongoDB (${DB_NAME}.notes)`);
  server.listen(PORT, () => console.log(`Server running at http://localhost:${PORT}`));
}

process.on('SIGINT', async () => {
  await client.close();
  process.exit(0);
});

start();
