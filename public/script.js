const form = document.getElementById('note-form');
const titleInput = document.getElementById('title');
const contentInput = document.getElementById('content');
const list = document.getElementById('notes');
const message = document.getElementById('message');

// Send a request and return the JSON, or throw the server's error
async function api(url, options) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

// textContent keeps note text from being run as HTML
function element(tag, text) {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}

function createCard(note) {
  const card = document.createElement('article');
  card.className = 'card';

  const button = element('button', 'Delete');
  button.addEventListener('click', async () => {
    try {
      await api(`/api/notes?id=${note._id}`, { method: 'DELETE' });
      await loadNotes();
      message.textContent = 'Note deleted';
    } catch (err) {
      message.textContent = err.message;
    }
  });

  card.append(
    element('h2', note.title),
    element('p', note.content),
    element('small', new Date(note.createdAt).toLocaleString()),
    button
  );
  return card;
}

async function loadNotes() {
  const notes = await api('/api/notes');
  list.replaceChildren(...notes.reverse().map(createCard));
  if (notes.length === 0) list.append(element('div', 'No notes yet. Add your first one above.'));
}

form.addEventListener('submit', async (event) => {
  event.preventDefault(); // stop the page from refreshing
  try {
    await api('/api/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: titleInput.value, content: contentInput.value }),
    });
    form.reset();
    await loadNotes();
    message.textContent = 'Note added';
  } catch (err) {
    message.textContent = err.message;
  }
});

loadNotes().catch((err) => { message.textContent = err.message; });
