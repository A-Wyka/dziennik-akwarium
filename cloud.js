const PROJECT_URL = 'https://ikzyafykqtkxftvcbepu.supabase.co';
const PUBLISHABLE_KEY = 'sb_publishable_zw2-TguVJwSIQ1OhCWBeUg_OQX9SlRR';
const OWNER_UID = '5de8f75f-5232-4356-909a-b167b2d37921';

const journalTable = 'aquarium_journal';
const bar = document.createElement('section');
bar.id='cloud-bar';
bar.className='a-row';
const testing=['localhost','127.0.0.1','[::1]',''].includes(location.hostname);
bar.innerHTML = `
  <span id="cloud-status" role="status">Ładowanie dziennika…</span>
  <button type="button" id="cloud-login" hidden>Zaloguj się jako właściciel</button>
  <button type="button" id="cloud-publish" hidden>Opublikuj zmiany</button>
  <button type="button" id="cloud-logout" hidden>Wyloguj</button>
`;

document.body.prepend(bar);

const statusEl = bar.querySelector('#cloud-status');
const loginBtn = bar.querySelector('#cloud-login');
const publishBtn = bar.querySelector('#cloud-publish');
const logoutBtn = bar.querySelector('#cloud-logout');
const mainEl = document.querySelector('main');
const footerEl = document.querySelector('footer');
const navButtons = document.querySelectorAll('.tab-btn');

const style = document.createElement('style');
style.textContent = `
  #cloud-login, #cloud-publish, #cloud-logout {
    padding: 5px 12px; border: 1px solid #65b9b3;
    border-radius: 8px; cursor: pointer;
  }
  #cloud-publish:disabled { opacity: .5; cursor: default; }
  [hidden] { display: none !important; }
  body.viewer form,
  body.viewer section:has(> form#param-form) > form,
  body.viewer button[onclick]:not(.tab-btn):not([onclick="exportDataJSON()"]),
  body.viewer label:has(#import-json-input) { display: none !important; }
`;
document.head.append(style);

let db;
let revision = 0;
let isOwner = false;
let dirty = false;
let publishing = false;
let conflicted = false;

function showJournal(visible) {
  mainEl.hidden = !visible;
  byId('tank-tools').hidden=!visible;
  footerEl.hidden = !visible;
  navButtons.forEach(button => { button.hidden = !visible; });
}

showJournal(false);
document.body.classList.add('viewer');

function setStatus(message) {
  statusEl.textContent = message;
}

function updatePublishButton() {
  publishBtn.hidden = !isOwner;
  publishBtn.disabled = !dirty || publishing || conflicted;
}

function markChanged() {
  if (!isOwner) return;
  dirty = true;
  if (!conflicted) setStatus(testing?'Test lokalny · Zapisz zmiany w tej przeglądarce.':'Zmiany czekają na publikację we wszystkich akwariach.');
  updatePublishButton();
}

window.addEventListener('journal-changed', markChanged);

window.addEventListener('beforeunload', event => {
  if (!dirty) return;
  event.preventDefault();
  event.returnValue = '';
});

loginBtn.onclick = async () => {
  const email = window.prompt('Podaj adres e-mail właściciela dziennika.');
  if (!email?.trim()) return;

  loginBtn.disabled = true;
  try {
    const { error } = await db.auth.signInWithOtp({
      email: email.trim(),
      options: {
        shouldCreateUser: false,
        emailRedirectTo: location.origin + location.pathname
      }
    });
    if (error) throw error;
    setStatus('Sprawdź pocztę i otwórz link na urządzeniu, na którym chcesz edytować.');
  } catch (error) {
    setStatus(`Logowanie nie powiodło się. ${error.message}`);
  } finally {
    loginBtn.disabled = false;
  }
};

logoutBtn.onclick = async () => {
  if (publishing) return;
  if (dirty && !window.confirm('Opuścić edycję i odrzucić nieopublikowane zmiany?')) {
    return;
  }

  const { error } = await db.auth.signOut({ scope: 'local' });
  if (error) {
    setStatus(`Wylogowanie nie powiodło się. ${error.message}`);
    return;
  }

  dirty = false;
  location.reload();
};

publishBtn.onclick = async () => {
  if (!isOwner || !dirty || publishing || conflicted) return;

  if (!testing && !confirm('Udostępnić publicznie wszystkie akwaria, zdjęcia, wpisy i bibliotekę?')) return;
  publishing = true;
  updatePublishButton();
  mainEl.inert = true;
  footerEl.inert = true;
  document.querySelector('header').inert = true;
  setStatus(testing?'Zapisywanie…':'Publikowanie…');

  try {
    const payload = packJournal(journal);
    if (testing) {
      await localCopy(payload);
      dirty=false;
      setStatus('Test lokalny · Zapisano w tej przeglądarce.');
      return;
    }
    const { data: saved, error } = await db
      .from(journalTable)
      .update({ data: payload, revision: revision + 1 })
      .eq('id', 1)
      .eq('revision', revision)
      .select('revision')
      .maybeSingle();

    if (error) throw error;

    if (!saved) {
      conflicted = true;
      setStatus(
        'Zapis nie został potwierdzony. Wyeksportuj swoje zmiany do JSON, ' +
        'odśwież stronę i porównaj wpisy z aktualną wersją.'
      );
      return;
    }

    revision = saved.revision;
    dirty = false;
    setStatus('Opublikowano. Po odświeżeniu goście zobaczą aktualne wpisy.');
  } catch (error) {
    setStatus(`Nie udało się potwierdzić publikacji. ${error.message}`);
  } finally {
    publishing = false;
    mainEl.inert = false;
    footerEl.inert = false;
    document.querySelector('header').inert = false;
    updatePublishButton();
  }
};

function localCopy(payload) {
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('aquarium-preview-v2',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('journal');
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const storeDB=open.result;
      const tx=storeDB.transaction('journal',payload?'readwrite':'readonly');
      const table=tx.objectStore('journal');
      const request=payload ? table.put(payload,'preview') : table.get('preview');
      tx.oncomplete=()=>{storeDB.close();resolve(request.result);};
      tx.onabort=()=>{storeDB.close();reject(tx.error);};
    };
  });
}

async function startPreview() {
  let data=await localCopy();
  let label='Zapis z tej przeglądarki';
  if (!data) {
    try {
      const reader=window.supabase.createClient(PROJECT_URL,PUBLISHABLE_KEY,{
        auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}
      });
      const result=await reader.from(journalTable).select('data').eq('id',1).single();
      data=result.data?.data;
    } catch { data=null; }
    label=data?'Kopia opublikowanych danych':'Przykładowe dane · wczytaj własny eksport JSON';
  }
  isOwner=true;
  document.body.classList.remove('viewer');
  showJournal(true);
  loadJournal(data || getDefaultData());
  publishBtn.textContent='Zapisz lokalnie';
  setStatus('Test lokalny · '+label);
  updatePublishButton();
}

async function startJournal() {
  try {
    if (testing) return await startPreview();
    db = window.supabase.createClient(PROJECT_URL, PUBLISHABLE_KEY);

    const { data: auth, error: authError } = await db.auth.getSession();
    if (authError) throw authError;

    isOwner = auth.session?.user?.id === OWNER_UID;
    loginBtn.hidden = Boolean(auth.session);
    logoutBtn.hidden = !auth.session;

    const { data: row, error } = await db
      .from(journalTable)
      .select('data, revision')
      .eq('id', 1)
      .single();

    if (error) throw error;
    revision = row.revision;

    if (!row.data && !isOwner) {
      setStatus('Właściciel jeszcze nie opublikował pierwszych wpisów.');
      return;
    }


    document.body.classList.toggle('viewer', !isOwner);
    showJournal(true);
    loadJournal(row.data ?? getDefaultData());

    if (!row.data) {
      dirty = true;
      setStatus('Wczytaj swoją kopię JSON, sprawdź wpisy i kliknij „Opublikuj zmiany”.');
    } else {
      setStatus(isOwner ? 'Tryb właściciela.' : 'Publiczny podgląd akwarium.');
    }
    updatePublishButton();
  } catch (error) {
    showJournal(false);
    setStatus(`Nie udało się wczytać dziennika. ${error.message}`);
  }
}

startJournal();