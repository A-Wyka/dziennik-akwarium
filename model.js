'use strict';

const categories = {
  livestock: 'Obsada', plants: 'Rośliny', equipment: 'Technika', products: 'Preparaty',
  materials: 'Podłoża i hardscape', kits: 'Zestawy akwariowe'
};
const productTypes = ['Nawóz', 'Środek na glony', 'Lek', 'Uzdatniacz', 'Bakterie', 'Inny'];
const units = ['ml', 'g', 'mg', 'krople', 'tabletki', 'miarki', 'kapsułki'];
const todayLocal = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0,10);
};
const uid = () => crypto.randomUUID();
const positive = n => Number.isFinite(n) && n > 0;
const grossLitres = ({length, width, height}) =>
  [length,width,height].every(positive) ? length * width * height / 1000 : null;

function labelAmount(amount, per, volume) {
  if (![amount, per, volume].every(positive)) return null;
  const result = amount * volume / per;
  return positive(result) ? Number(result.toPrecision(12)) : null;
}

function blankTank(name) {
  return {
    id: uid(), name, type:'Ogólne', length:null, width:null, height:null, net:null,
    change:null, days:7, specs:{tank:'', substrate:'', filter:'', light:'', co2:'', temp:''},
    livestock:[], plants:[], equipment:[], products:[], materials:[], measurements:[], maintenance:[], gallery:[]
  };
}

function starterCatalog() {
  const presets = [
    ['equipment','Filtr','Oase EcoFlow 150'], ['equipment','Oświetlenie','Aquael Leddy Tube Day & Night'],
    ['equipment','CO₂','Tropica CO₂ System Nano'], ['equipment','Grzałka','Grzałka z termostatem'],
    ['equipment','Filtr','Filtr gąbkowy'], ['equipment','Napowietrzanie','Napowietrzacz'],
    ['products','Uzdatniacz','Tetra AquaSafe'], ['products','Bakterie','Tetra SafeStart'],
    ['products','Nawóz','Tropica Premium Nutrition'], ['products','Środek na glony','Tetra AlguMin'],
    ['products','Lek','sera baktopur'], ['products','Nawóz','Tropica Specialised Nutrition']
  ];
  return presets.map(([kind,group,name],index) => ({id:uid(),kind,group,name,sample:index+1,unit:'ml'}));
}

const catalogRevision = 24;
function addCatalogUpdate(book) {
  for (const tank of book.tanks) {
    tank.materials ??= [];
    for (const entry of tank.equipment || []) {
      if (entry.sample===3 && entry.group==='CO₂') entry.group='Zestaw CO₂';
      if (entry.group==='Filtr' && [1,5].includes(entry.sample)) entry.group='Filtr wewnętrzny';
    }
  }
  if (book.catalogRevision >= catalogRevision) return;
  const previous = book.catalogRevision || 0;
  for (const entry of book.catalog) {
    if (entry.group==='Filtr' && [1,5].includes(entry.sample)) entry.group='Filtr wewnętrzny';
    if (entry.sample===3 && entry.group==='CO₂') entry.group='Zestaw CO₂';
  }
  const normalize = text => String(text || '').toLowerCase().replace(/[^a-z0-9ąćęłńóśźż]/g,'');
  const key = item => item.kind + ':' + normalize(item.name);
  const scientific = new Set(book.catalog.filter(item=>item.latinName).map(item=>item.kind+':'+normalize(item.latinName)));
  const existing = new Set(book.catalog.map(key));
  for (const preset of aquariumPresets) {
    if (previous >= (preset.revision || 21) || existing.has(key(preset))) continue;
    // Colour varieties share a species name. Match these by variety instead.
    if (preset.variety && [preset.variety, preset.latinName+' '+preset.variety].some(name=>existing.has(key({...preset,name})))) continue;
    if (!preset.variety && preset.latinName && scientific.has(preset.kind+':'+normalize(preset.latinName))) continue;
    book.catalog.push({...preset,id:uid()});
    existing.add(key(preset));
  }
  book.catalogRevision=catalogRevision;
}

function rememberSpecies(book,kind,item) {
  const name = item.name.replace(/\s+\d+\s*[x×]\s*$/i,'').trim() || item.name;
  const match = book.catalog.find(c => c.kind === kind && c.name.toLowerCase() === name.toLowerCase());
  if (!match) {
    book.catalog.push({id:uid(),kind,name,latinName:item.latinName || '',photo:item.photo || ''});
  } else {
    if (!match.photo && item.photo) match.photo = item.photo;
    if (!match.latinName && item.latinName) match.latinName = item.latinName;
  }
}

// Images are shared by content across species, galleries and the catalog.
function packJournal(book) {
  const photos = new Map();
  const images = [];
  const content = JSON.stringify(book, (key,value) => {
    if (key !== 'photo' || !value) return value;
    if (!photos.has(value)) {
      photos.set(value, images.length);
      images.push(value);
    }
    return photos.get(value);
  });
  return {...JSON.parse(content),images};
}

function readJournal(input) {
  const fail = () => { throw new Error('Nieprawidłowy format dziennika lub uszkodzone zdjęcie.'); };
  if (!input || typeof input !== 'object') fail();
  let book;
  if (input.version === 2) {
    const {images,...rest} = input;
    if (!Array.isArray(images)) fail();
    book = JSON.parse(JSON.stringify(rest),(key,value) => {
      if (key !== 'photo' || value === '') return value;
      if (!Number.isInteger(value) || !images[value]) fail();
      return images[value];
    });
  } else {
    if (input.version || !input.specs || !Array.isArray(input.measurements)) fail();
    const tank = {...blankTank('Aquael OptiSet 125'),change:20,...input};
    book = {version:2,tanks:[tank],catalog:starterCatalog()};
    for (const kind of ['livestock','plants']) {
      for (const entry of tank[kind]) rememberSpecies(book,kind,entry);
    }
  }
  if (!Array.isArray(book.tanks) || !book.tanks.length || !Array.isArray(book.catalog)) fail();
  addCatalogUpdate(book);
  const ids = new Set();
  for (const item of [...book.tanks,...book.catalog]) {
    if (!item || typeof item.name !== 'string' || !item.name.trim() ||
        typeof item.id !== 'string' || !item.id || ids.has(item.id)) fail();
    ids.add(item.id);
  }
  for (const entry of book.catalog) {
    if (entry.kind==='kits' && ![entry.length,entry.width,entry.height,entry.nominal].every(positive)) fail();
    if (!Object.hasOwn(categories,entry.kind) || (entry.kind==='products' && !units.includes(entry.unit))) fail();
  }
  const checkPhoto = item => {
    if (item.photo && (typeof item.photo !== 'string' || !/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(item.photo))) fail();
  };
  book.catalog.forEach(checkPhoto);
  for (const tank of book.tanks) {
    if (!tank.specs || typeof tank.specs !== 'object' || !Number.isInteger(tank.days) || tank.days < 1) fail();
    for (const key of ['net','nominal','length','width','height','change']) {
      if (tank[key] != null && !positive(tank[key])) fail();
    }
    for (const kind of ['livestock','plants','equipment','products','materials','gallery','measurements','maintenance']) {
      if (!Array.isArray(tank[kind])) fail();
      for (const item of tank[kind]) {
        if (!item || typeof item !== 'object') fail();
        checkPhoto(item);
        if (['gallery','measurements','maintenance'].includes(kind)) {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(item.date)) fail();
          if (kind === 'gallery' ? !item.photo : !Number.isSafeInteger(item.id)) fail();
        } else if (typeof item.name !== 'string') fail();
        if (['equipment','products','materials'].includes(kind) && item.kind!==kind) fail();
        if (kind==='materials' && (!positive(item.qty) || !['kg','g','l','ml','szt.'].includes(item.measure))) fail();
        if (kind === 'products' && !units.includes(item.unit)) fail();
        if (kind === 'livestock' && (!Number.isInteger(item.count) || item.count<0)) fail();
      }
    }
  }
  return book;
}
