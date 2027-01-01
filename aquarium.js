'use strict';

let journal;
let activeTab = 'dashboard';
const byId = id => document.getElementById(id);
const dialogBox = byId('edit-box');
const editForm = byId('edit-form');
const format = value => value.toLocaleString('pl-PL',{maximumSignificantDigits:10});
const litres = value => format(value) + ' l';
const groups = {
  products:productTypes,
  materials:['Podłoże aktywne','Bazalt','Piasek','Żwir','Substrat','Kratka pod podłoże','Dekoracja naturalna','Kamienie lawowe','Tło na tylną szybę','Inne'],
  kits:['Zestaw'],
  equipment:['Filtr zewnętrzny','Filtr wewnętrzny','Filtr','Grzałka','Termometr','Oświetlenie','Zestaw CO₂','CO₂','Napowietrzanie','Sterowanie','Inne'],
  livestock:['Ryba','Krewetka','Ślimak','Inne'], plants:['Roślina','Mech','Wątrobowiec','Glon','Inne']
};

function element(tag, text, cls) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
function control(title, fn, cls='') {
  const button = element('button',title,'control ' + cls);
  button.type = 'button';
  button.onclick = fn;
  return button;
}
function setOptions(select, pairs, selected) {
  select.replaceChildren(...pairs.map(([value,title]) => new Option(title,value)));
  if (selected != null) select.value=selected;
}
function field(name,title,value='',type='text',required=false) {
  const label = element('label',title,'field');
  const input = element(Array.isArray(type) ? 'select':'input',null,'a-input');
  input.name = name;
  input.required = required;
  if (Array.isArray(type)) {
    setOptions(input,type.map(option => Array.isArray(option) ? option : [option,option]),value || undefined);
  } else {
    input.type=type;
    if (type==='number') {input.min='0.000001';input.step='any';}
    input.value = value ?? '';
  }
  label.append(input);
  return label;
}
function group(...nodes) {
  const line = element('div',null,nodes.length===3?'triple':'split');
  line.append(...nodes);
  return line;
}
function openEditor(title,inputs,save,submitText='Zapisz') {
  if (!isOwner || publishing) return;
  const heading = element('h2',title);
  heading.id='box-title';
  const actions=element('div',null,'actions');
  const submit=element('button',submitText,'control primary');
  submit.type='submit';
  actions.append(submit,control('Anuluj',()=>dialogBox.close()));
  const error=element('p',null,'text-rose-300');
  error.role='alert';
  editForm.replaceChildren(heading,...inputs,error,actions);
  editForm.onsubmit=async event=>{
    event.preventDefault();
    if (submit.disabled || !isOwner) return;
    const formData=new FormData(editForm);
    const values=Object.fromEntries(formData);
    for (const key of Object.keys(values)) {
      if (typeof values[key]==='string') values[key]=values[key].trim();
    }
    const current=appData;
    submit.disabled=true;
    editForm.inert=true;
    dialogBox.oncancel=e=>e.preventDefault();
    try {
      if ('title' in values && !values.title) throw Error('Wpisz nazwę.');
      if (editForm.elements.image?.multiple) {
        const files=formData.getAll('image');
        values.photos=[];
        for (const [index,file] of files.entries()) {
          error.textContent='Przygotowywanie zdjęć · '+(index+1)+' / '+files.length;
          try {
            values.photos.push(await smallPhoto(file,1280));
          } catch {
            throw Error('Nie udało się otworzyć pliku „'+file.name+'”. Wybierz ponownie zdjęcia w formacie JPG lub PNG. Żadne zdjęcie z tej serii nie zostało zapisane.');
          }
        }
      } else if (values.image?.size) {
        try {values.photo = await smallPhoto(values.image,values.date ? 1280 : 640);}
        catch {throw Error('Nie udało się otworzyć zdjęcia. Spróbuj pliku JPG lub PNG.');}
      }
      if (!isOwner || current!==appData || !dialogBox.open) return;
      save(values);
      saveData();
      dialogBox.close();
      drawHeader();
      switchTab(activeTab);
    } catch (e) {
      error.textContent=e.message;
    } finally {
      submit.disabled=false;
      editForm.inert=false;
      dialogBox.oncancel=null;
    }
  };
  dialogBox.showModal();
}
function imageField(oldPhoto,mandatory=false) {
  const box=element('div');
  const picker=field('image',oldPhoto?'Zmień zdjęcie':'Zdjęcie','','file',mandatory && !oldPhoto);
  const input=picker.querySelector('input');
  input.accept='image/*';
  if (oldPhoto) {
    const preview=element('img');
    preview.src=oldPhoto;
    preview.alt='Aktualne zdjęcie';
    box.append(preview);
    if (!mandatory) {
      const remove=element('label',' Usuń dotychczasowe zdjęcie','muted');
      const check=element('input');
      check.type='checkbox';
      check.name='clear';
      remove.prepend(check);
      box.append(remove);
    }
  }
  box.append(picker);
  return box;
}

function renderSpecs() {
  const view=byId('specs-view');
  view.replaceChildren();
  for (const {key,title,value} of technicalSpecs(appData)) {
    if (!value && !['tank','filter','light','co2','temp','substrate'].includes(key)) continue;
    const card=element('div',null,'p-3 rounded-xl bg-abyss-800/70 border border-abyss-700/60');
    if (key==='substrate' || key==='products') card.classList.add('spec-wide');
    const color=['temp','co2'].includes(key) ? 'accent' : 'text-white';
    card.append(element('div',title,'text-xs text-slate-400'),
      element('div',value || '—','spec-value font-medium mt-0.5 '+color));
    view.append(card);
  }
}

function editSpecs() {
  const inputs=[element('p','Opis aktualizuje się po zmianie wyposażenia i materiałów. Wpisz własny tekst, aby zastąpić wybrane pole. Odznacz „Własny opis”, aby przywrócić automatyczne aktualizacje.','muted')];
  const changes=[];
  for (const {key,title,draft,auto,manual,value} of technicalSpecs(appData)) {
    if (key==='temp') {
      inputs.push(field(key,title,value));
      continue;
    }
    const box=element('div',null,'field');
    const row=element('div',null,'a-row');
    const label=element('label',title);
    const input=element('textarea',null,'a-input');
    label.htmlFor=input.id='spec-'+key;
    input.name=key;
    input.value=value;
    input.placeholder='Brak przypisanych pozycji';
    const option=element('label',null,'actions cursor-pointer');
    const custom=element('input',null,'accent-teal-400');
    custom.type='checkbox';
    custom.checked=manual;
    custom.setAttribute('aria-label','Własny opis · '+title);
    option.append(custom,'Własny opis');
    row.append(label,option);
    const preview=element('small',null,'spec-value');
    let saved=draft || auto;
    let touched=false;
    function refresh() {
      input.rows=Math.min(6,Math.max(1,input.value.split('\n').length,Math.ceil(input.value.length/48)));
      preview.hidden=!custom.checked;
      preview.textContent=!touched && !auto && !appData.specModes?.[key]
        ? 'Ten wcześniejszy opis będzie widoczny do przypisania pozycji. Edytuj go, aby zachować go na stałe.'
        : 'Automatycznie · '+(auto || 'brak pozycji');
      input.classList.toggle('spec-auto',!custom.checked);
    }
    custom.onchange=()=>{
      touched=true;
      input.value=custom.checked ? saved : auto;
      refresh();
    };
    input.oninput=()=>{
      touched=true;
      custom.checked=true;
      saved=input.value;
      refresh();
    };
    refresh();
    box.append(row,input,preview);
    inputs.push(box);
    changes.push(()=>{
      if (!touched) return;
      appData.specModes ??= {};
      appData.specModes[key]=custom.checked ? 'manual' : 'auto';
      if (custom.checked) appData.specs[key]=input.value.trim();
    });
  }
  openEditor('Specyfikacja · '+appData.name,inputs,values=>{
    for (const apply of changes) apply();
    appData.specs.temp=values.temp;
  });
}

function drawHeader() {
  const tank=appData;
  const gross=grossLitres(tank);
  const dimensions=gross ? [tank.length,tank.width,tank.height].map(format).join(' × ')+' cm' : '';
  byId('tank-title').textContent=tank.name;
  document.title=tank.name+' · Dziennik akwarium';
  byId('tank-meta').textContent=[tank.type,dimensions,tank.nominal ? litres(tank.nominal)+' katalogowo' : gross ? litres(gross)+' brutto':'',
    tank.net ? litres(tank.net)+' netto':'',tank.specs.temp].filter(Boolean).join('  ·  ');
  setOptions(byId('tank-picker'),journal.tanks.map(t=>[t.id,t.name]),tank.id);
  byId('tank-picker').hidden=journal.tanks.length===1;
  byId('tank-tools').hidden=false;
  byId('maint-liters').max=tank.net || '';
}
function activateTank(tank) {
  appData=tank;
  hidePreview();
  byId('param-form').reset();
  byId('maint-date').form.reset();
  byId('maint-date').value=byId('input-date').value=todayLocal();
  byId('maint-liters').value=tank.change || 0;
  byId('table-search').value='';
  byId('filter-alerts-only').checked=false;
  byId('product').replaceChildren();
  byId('basis').value='net';
  byId('find').value='';
  drawHeader();
  switchTab('dashboard');
}
function loadJournal(data) {
  const book=readJournal(data);
  journal=book;
  activateTank(book.tanks[0]);
}
byId('tank-picker').onchange=event=>{
  const tank=journal.tanks.find(t=>t.id===event.target.value);
  if (tank) activateTank(tank);
};
function editTank(create,kit=null) {
  const tank=create?blankTank(kit?.name || ''):appData;
  if (kit) {
    const {length,width,height,nominal}=kit;
    Object.assign(tank,{length,width,height,nominal,kit:{...kit}});
    tank.specs.tank=[kit.name,kit.note].filter(Boolean).join(' · ');
  }
  const grossPreview=element('p',null,'accent');
  const inputs=[
    field('title','Nazwa akwarium',tank.name,'text',true),
    field('type','Przeznaczenie',tank.type,['Ogólne','Kwarantanna','Roślinne','Krewetkarium','Hodowlane','Inne']),
    group(field('length','Długość (cm)',tank.length,'number'),field('width','Szerokość (cm)',tank.width,'number'),field('height','Wysokość (cm)',tank.height,'number')),
    grossPreview,field('nominal','Pojemność katalogowa (l)',tank.nominal,'number'),field('net','Faktyczna ilość wody netto (l)',tank.net,'number'),
    element('p','Wymiary dają objętość prostopadłościanu. Do przeliczeń wpisz ilość wody po uwzględnieniu podłoża, dekoracji i poziomu napełnienia.','muted'),
    group(field('change','Szybka podmiana (l)',tank.change,'number'),field('days','Odstęp (dni)',tank.days,'number',true))
  ];
  inputs.at(-1).querySelector('[name=days]').step='1';
  inputs.at(-1).querySelector('[name=days]').min='1';
  openEditor(create?'Nowe akwarium':'Ustawienia akwarium',inputs,v=>{
    const numbers={};
    for (const key of ['length','width','height','nominal','net','change','days']) numbers[key]=v[key]?Number(v[key]):null;
    const gross=grossLitres(numbers);
    if ((numbers.length || numbers.width || numbers.height) && !gross) throw Error('Podaj wszystkie trzy wymiary lub wyczyść je.');
    if (gross && numbers.net && numbers.net>gross+1e-8) throw Error('Sprawdź wymiary i litry netto. Objętość wody przekracza pojemność zbiornika.');
    if (numbers.net && numbers.change>numbers.net) throw Error('Podmiana przekracza objętość netto.');
    if (journal.tanks.some(t=>t!==tank && t.name.toLowerCase()===v.title.toLowerCase())) throw Error('Masz już akwarium o tej nazwie.');
    Object.assign(tank,numbers,{name:v.title,type:v.type});
    if (create) {
      journal.tanks.push(tank);
      activateTank(tank);
      activeTab='tank';
    }
    byId('maint-liters').value=tank.change||0;
    syncVolume();
  });
  const update=()=>{
    const f=editForm.elements;
    const total=grossLitres({length:editForm.querySelector('[name=length]').valueAsNumber,width:f.width.valueAsNumber,height:f.height.valueAsNumber});
    grossPreview.textContent=total?'Pojemność geometryczna · '+litres(total):'Wpisz wymiary, aby obliczyć pojemność brutto.';
  };
  if (create && !kit) {
    const browse=control('Wybierz gotowy zestaw',()=>{
      dialogBox.close();
      library('kits');
    });
    inputs[0].before(browse);
  }
  if (!create) {
    const remove=control('Usuń akwarium',()=>confirmTankRemoval(tank),'danger');
    remove.disabled=journal.tanks.length===1;
    const footer=element('div',null,'tank-removal');
    footer.append(remove);
    if (remove.disabled) footer.append(element('p','W dzienniku musi zostać przynajmniej jedno akwarium.','muted'));
    editForm.append(footer);
  }
  inputs[2].oninput=update;
  update();
}
byId('new-tank').onclick=()=>editTank(true);
byId('edit-tank').onclick=()=>editTank(false);

function confirmTankRemoval(tank) {
  if (!isOwner || publishing || tank!==appData || journal.tanks.length<=1) return;
  const summary=element('p','Usuniesz to akwarium wraz z obsadą, roślinami, wyposażeniem i historią. Pozostałe akwaria i wspólna biblioteka zostaną zachowane.');
  const counts=element('p',`Pomiary · ${tank.measurements.length}  |  Pielęgnacja · ${tank.maintenance.length}  |  Zdjęcia · ${tank.gallery.length}`,'muted');
  const backup=control('Pobierz kopię dziennika (JSON)',exportDataJSON);
  const warning=element('p','Po opublikowaniu zmian odtworzenie danych będzie wymagało kopii dziennika.','text-rose-300');
  const name=field('confirmation','Aby potwierdzić, wpisz „'+tank.name+'”','','text',true);
  name.querySelector('input').autocomplete='off';
  dialogBox.close();
  openEditor('Usunąć akwarium „'+tank.name+'”?',[summary,counts,backup,warning,name],values=>{
    if (!isOwner || publishing || appData!==tank || !journal.tanks.includes(tank) || journal.tanks.length<=1)
      throw Error('Nie można usunąć tego akwarium.');
    if (values.confirmation!==tank.name.trim()) throw Error('Wpisz dokładną nazwę akwarium.');
    journal.tanks=journal.tanks.filter(other=>other!==tank);
    activateTank(journal.tanks[0]);
    showToast('Usunięto akwarium z dziennika. Zmiana czeka na zapis.');
  },'Potwierdź usunięcie');
  editForm.querySelector('button[type=submit]').className='control danger-confirm';
}

function editMaintenance(item) {
  if (!isOwner || publishing || !appData.maintenance.includes(item)) return;
  const date=field('date','Data zabiegu',item.date,'date',true);
  date.querySelector('input').max='9999-12-31';
  const volume=field('liters','Podmiana wody (l)',item.liters ?? 0,'number',true);
  const input=volume.querySelector('input');
  input.min='0';
  if (appData.net) input.max=appData.net;
  const notes=element('label','Uwagi / obserwacje','field');
  const text=element('textarea',null,'a-input');
  text.name='notes';
  text.rows=4;
  text.value=item.notes || '';
  notes.append(text);
  openEditor('Edytuj wpis pielęgnacji',[
    group(date,volume),element('p','Wpisz 0 l, jeśli zabieg nie obejmował podmiany wody.','muted'),
    field('supplements','Podane preparaty / nawozy',item.supplements),notes
  ],values=>{
    if (publishing || !appData.maintenance.includes(item)) throw Error('Otwórz wpis ponownie.');
    const liters=Number(values.liters);
    if (!Number.isFinite(liters) || liters<0 || (appData.net && liters>appData.net))
      throw Error('Sprawdź ilość podmienionej wody.');
    Object.assign(item,{date:values.date,liters,supplements:values.supplements,notes:values.notes});
    renderSchedule();
    showToast('Zaktualizowano wpis pielęgnacji.');
  },'Zapisz zmiany');
}

function renderSchedule() {
  const last=getSortedMaintenance().find(m=>Number(m.liters)>0);
  const days=appData.days;
  const amount=appData.change;
  byId('schedule').textContent='Podmiany · '+(amount?litres(amount)+' ':'')+'co '+days+(days===1?' dzień':' dni');
  byId('quick').textContent=amount?'+ Zapisz podmianę '+litres(amount):'+ Wpisz podmianę';
  const status=byId('water-change-status-text');
  const details=byId('water-change-last-details');
  details.textContent='';
  status.textContent='Brak zapisanych podmian.';
  if (last) {
    const diff=Math.round((Date.parse(todayLocal())-Date.parse(last.date))/86400000);
    status.textContent=diff===days?'Termin podmiany wypada dzisiaj.':diff>days?
      'Po terminie · '+(diff-days)+' dni':'Do następnej podmiany · '+(days-diff)+' dni';
    details.textContent='Ostatnia podmiana · '+last.date+' · '+litres(Number(last.liters));
  }
  byId('tank-facts').textContent=appData.net ? 'Woda netto · '+litres(appData.net) : 'Objętość netto nieustalona';
  const cover=byId('cover');
  const shot=appData.gallery.find(p=>p.id===appData.coverId)||sortedShots()[0];
  cover.hidden=!shot;
  cover.replaceChildren();
  if (shot) {
    const image=element('img');
    image.src=shot.photo;
    image.alt=shot.note||appData.name;
    cover.append(image,element('span',shot.date+' · Galeria ('+appData.gallery.length+')'));
    cover.onclick=()=>switchTab('album');
  }
}
function quickChange() {
  if (!isOwner) return;
  if (!appData.change) return switchTab('maintenance');
  appData.maintenance.push({id:Date.now(),date:todayLocal(),liters:appData.change,notes:'Szybka podmiana',supplements:''});
  saveData();
  renderDashboard();
  showToast('Zapisano podmianę.');
}

function sortedShots() {
  return [...appData.gallery].sort((a,b)=>b.date.localeCompare(a.date)||b.created-a.created);
}
function editShot(shot) {
  const picker=imageField(shot?.photo,true);
  const input=picker.querySelector('input[type=file]');
  if (!shot) {
    input.multiple=true;
    const hint=element('p','Wybierz kilka zdjęć naraz. Każde dostanie własny wpis z tą samą datą i opisem.','muted');
    picker.append(hint);
    input.onchange=()=>{hint.textContent='Wybrane zdjęcia · '+input.files.length;};
  }
  openEditor(shot?'Edytuj zdjęcie':'Dodaj zdjęcia akwarium',[
    field('date','Data zdjęcia',shot?.date || todayLocal(),'date',true),
    field('note','Opis zmian',shot?.note),picker
  ],v=>{
    if (shot) {
      Object.assign(shot,{photo:v.photo||shot.photo,note:v.note,date:v.date});
      return;
    }
    const now=Date.now();
    const records=v.photos.map((photo,index)=>({
      id:uid(),created:now-index,photo,note:v.note,date:v.date
    }));
    appData.gallery.push(...records);
  });
}
function photoButton(item,description) {
  const button=element('button');
  button.type='button';
  const image=element('img');
  image.alt=description;
  image.loading='lazy';
  image.src=item.photo;
  button.append(image);
  button.onclick=()=>{
    byId('photo-title').textContent=description;
    const large=photoView.querySelector('img');
    large.src=item.photo;
    large.alt=description;
    photoView.showModal();
  };
  return button;
}
function renderAlbum() {
  const list=byId('album');
  list.replaceChildren();
  const shots=sortedShots();
  if (!shots.length) list.append(element('p','To akwarium nie ma jeszcze zdjęć.','muted'));
  for (const shot of shots) {
    const tile=element('article',null,'tile');
    const chosen=appData.coverId?appData.coverId===shot.id:shot===shots[0];
    tile.append(photoButton(shot,shot.date+' · '+(shot.note||appData.name)),element('h3',shot.date+(chosen?' · Okładka':'')),element('p',shot.note,'muted'));
    if (isOwner) {
      const actions=element('div',null,'actions');
      actions.append(control('Edytuj',()=>editShot(shot)));
      if (!chosen) actions.append(control('Na okładkę',()=>{appData.coverId=shot.id;saveData();renderAlbum();}));
      actions.append(control('Usuń',()=>{
        if (!confirm('Usunąć zdjęcie z '+shot.date+'?')) return;
        appData.gallery=appData.gallery.filter(s=>s!==shot);
        if (chosen) delete appData.coverId;
        saveData();
        renderAlbum();
      },'danger'));
      tile.append(actions);
    }
    list.append(tile);
  }
}
byId('new-photo').onclick=()=>editShot();

setOptions(byId('kind'),Object.entries(categories));
setOptions(byId('unit'),units.map(u=>[u,u]));
function library(kind) {
  byId('kind').value=kind;
  clearLibraryFilters();
  byId('find').value='';
  switchTab('library');
}
function entryEditor(kind,original=null,local=false) {
  const item=original||{};
  const biological=['plants','livestock'].includes(kind);
  const fieldsList=[
    field('title','Nazwa',item.name,'text',true),
    field('group','Typ',item.group,groups[kind])
  ];
  if (kind!=='livestock') fieldsList.push(field('brand','Producent',brandOf(item)));
  if (kind==='kits') fieldsList.push(
    group(field('length','Długość (cm)',item.length,'number',true),field('width','Szerokość (cm)',item.width,'number',true),field('height','Wysokość (cm)',item.height,'number',true)),
    field('nominal','Pojemność katalogowa (l)',item.nominal,'number',true)
  );
  if (kind==='materials' && local) fieldsList.push(materialAmount(item));
  if (biological) fieldsList.push(field('latin','Nazwa łacińska',item.latinName));
  if (kind==='products') {
    if (guideFor(item)) fieldsList.push(infoBlock(item));
    fieldsList.push(element('p','Opcjonalna proporcja z etykiety dla tego wariantu produktu','muted'),
      group(field('amount','Ilość',item.amount,'number'),field('unit','Jednostka',item.unit,units),field('per','Na litry',item.per,'number')));
  }
  if (local && kind==='equipment') fieldsList.push(field('qty','Liczba urządzeń',item.qty||1,'number',true));
  fieldsList.push(field('note',kind==='products'?'Wariant i uwagi z etykiety':'Opis / parametry',item.note),imageField(item.photo));
  const title=local?'Edycja w akwarium':original?'Edycja wzorca biblioteki':'Nowa pozycja · '+categories[kind];
  openEditor(title,fieldsList,v=>{
    if (kind==='products' && Boolean(v.amount)!==Boolean(v.per)) throw Error('Wpisz ilość i liczbę litrów razem.');
    if (v.qty && (!v.measure || v.measure==='szt.') && !Number.isInteger(Number(v.qty))) throw Error('Podaj pełną liczbę urządzeń.');
    const updated={kind,name:v.title,group:v.group,note:v.note,photo:v.photo||(v.clear?'':item.photo||'')};
    if (kind!=='livestock') updated.brand=v.brand;
    if (kind==='kits') {
      for (const key of ['length','width','height','nominal']) updated[key]=Number(v[key]);
    }
    if (v.measure) updated.measure=v.measure;
    if (biological) updated.latinName=v.latin;
    if (v.qty) updated.qty=Number(v.qty);
    if (kind==='products') Object.assign(updated,{amount:Number(v.amount)||null,per:Number(v.per)||null,unit:v.unit});
    if (original && (v.clear || v.photo || v.title!==original.name)) delete original.sample;
    if (original) Object.assign(original,updated);
    else journal.catalog.push({id:uid(),...updated});
  });
}
function materialAmount(item) {
  const unit=item.measure || (['Dekoracja naturalna','Tło na tylną szybę','Kratka pod podłoże'].includes(item.group)?'szt.':item.group==='Podłoże aktywne'?'l':'kg');
  return group(field('qty','Ilość',item.qty || item.defaultQty || 1,'number',true),field('measure','Jednostka',unit,['kg','g','l','ml','szt.']));
}
function assignEntry(entry) {
  const kind=entry.kind;
  const inputs=[element('p',entry.name,'accent')];
  const shown=withPreview(entry);
  if (shown.photo) inputs.push(photoButton(shown,entry.name));
  if (kind==='livestock') inputs.push(field('status','Status','active',[['active','W zbiorniku'],['planned','Planowane']]));
  if (kind==='products') inputs.push(infoBlock(entry,true));
  if (kind==='materials') inputs.push(materialAmount(entry));
  else if (kind!=='products') inputs.push(field('qty','Liczba sztuk',1,'number',true));
  openEditor('Dodaj do · '+appData.name,inputs,v=>{
    const qty=Number(v.qty||1);
    if ((!v.measure || v.measure==='szt.') && !Number.isSafeInteger(qty)) throw Error('Podaj pełną liczbę sztuk.');
    const copy={...entry,id:Date.now(),sourceId:entry.id};
    if (kind==='livestock') Object.assign(copy,{count:qty,status:v.status});
    if (kind==='plants') copy.name=entry.name+' '+qty+'x';
    if (kind==='equipment') copy.qty=qty;
    if (kind==='materials') Object.assign(copy,{qty,measure:v.measure});
    appData[kind].push(copy);
    activeTab=kind==='products'?'dose':'tank';
    if (kind==='products') byId('product').replaceChildren();
  },'Dodaj do akwarium');
}
// Catalog images are static assets. Keep them out of the saved journal.
function withPreview(entry) {
  if (entry.photo || !Number.isInteger(entry.sample) || entry.sample<1 || entry.sample>12+aquariumPresets.length) return entry;
  return {...entry,photo:'./podglad/'+entry.sample+'.jpg'};
}
function tankRange(entry) {
  const limits=equipmentLimits[entry.name];
  return limits && entry.kind==='equipment' ? limits : null;
}
function rangeCaption(entry) {
  const r=tankRange(entry);
  if (!r) return '';
  return (r[0] ? r[0]+'–' : r[2] ? 'poniżej ' : 'do ')+r[1]+' l';
}
function catalogLink(label,url) {
  const link=element('a',label+' ↗','underline');
  link.href=url;
  link.target='_blank';
  link.rel='noopener noreferrer';
  return link;
}
function catalogTile(entry,local) {
  const tile=element('article',null,'tile');
  const shown=withPreview(entry);
  if (shown.photo) tile.append(photoButton(shown,entry.name));
  if (shown!==entry) {
    const caption=element('p','Zdjęcie poglądowe','muted');
    const source=catalogPhotoSources[entry.sample];
    if (source) caption.append(' · ',catalogLink('źródło',source));
    tile.append(caption);
  }
  const heading=entry.name+(entry.qty?' × '+format(entry.qty)+(entry.measure?' '+entry.measure:''):'');
  tile.append(element('h3',heading));
  if (tankRange(entry)) tile.append(element('p','Akwarium · '+rangeCaption(entry),'accent'));
  if (entry.latinName) tile.append(element('i',entry.latinName,'accent'));
  if (entry.kind==='kits') {
    tile.append(element('p',litres(entry.nominal)+' · '+[entry.length,entry.width,entry.height].map(format).join(' × ')+' cm','accent'));
  }
  if (entry.group && entry.kind!=='kits') {
    const groupLabel=entry.kind==='plants' && entry.brand ? entry.group+' · '+entry.brand : entry.group;
    tile.append(element('p',groupLabel,'muted'));
  }
  if (entry.kind==='products') tile.append(infoBlock(entry));
  if (entry.amount && entry.per) tile.append(element('p','Własna proporcja · '+format(entry.amount)+' '+entry.unit+' / '+litres(entry.per),'accent'));
  if (entry.note) tile.append(element('p',entry.note,'muted'));
  const productLink=Number.isInteger(entry.sample) && catalogProductLinks[entry.sample];
  if (productLink) tile.append(catalogLink('Karta produktu',productLink));
  const actions=element('div',null,'actions');
  if (local && entry.kind==='products') actions.append(control('Przelicz',()=>{
    byId('product').value=entry.id;
    useProduct();
    byId('product').focus();
    byId('product').scrollIntoView({block:'center'});
  }));
  if (isOwner) {
    if (entry.kind==='kits') actions.append(control('Utwórz akwarium',()=>editTank(true,entry),'primary'));
    else if (!local) actions.append(control('Dodaj do akwarium',()=>assignEntry(entry),'primary'));
    actions.append(control('Edytuj',()=>entryEditor(entry.kind,entry,local)),
      control(local?'Odłącz':'Usuń',()=>{
        if (!confirm((local?'Odłączyć z tego akwarium':'Usunąć wzorzec z biblioteki')+' · '+entry.name+'?')) return;
        const list=local?appData[entry.kind]:journal.catalog;
        list.splice(list.indexOf(entry),1);
        saveData();
        switchTab(activeTab);
      },'danger'));
  }
  if (actions.childElementCount) tile.append(actions);
  return tile;
}
function brandOf(entry) {
  if (entry.brand != null) return entry.brand;
  return entry.name?.match(/^(eSHa|Aqua Nova|Aquael|Oase|Tropica|Tetra|sera|INVITAL|Eheim|Juwel|Diversa|Seachem|QualDrop|JBL|Aquaforest|ADA)\b/i)?.[0] || '';
}
function clearLibraryFilters() {
  for (const id of ['subgroup','manufacturer','find','litre-filter']) byId(id).value='';
}
function filterMenu(id,entries,caption) {
  const select=byId(id);
  const values=[...new Set(entries.filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pl'));
  const current=values.includes(select.value)?select.value:'';
  setOptions(select,[['',caption],...values.map(v=>[v,v])],current);
  select.hidden=values.length+(entries.some(v=>!v) ? 1 : 0)<2 && !current;
  return current;
}
function renderLibrary() {
  const kind=byId('kind').value;
  const simplify = v => v.toLowerCase().replaceAll('spacegrid','scapegrid').replaceAll('vellisneria','vallisneria').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replaceAll('ł','l').replaceAll('×','x').replace(/[^a-z0-9]/g,'');
  const terms=byId('find').value.trim().split(/\s+/).map(simplify);
  const equipment=kind==='equipment';
  byId('volume-wrap').hidden=!equipment;
  const volume=equipment ? byId('litre-filter').valueAsNumber : NaN;
  const entries=journal.catalog.filter(entry=>entry.kind===kind);
  const brand=filterMenu('manufacturer',entries.map(brandOf),'Wszyscy producenci');
  const available=entries.filter(entry=>!brand || brandOf(entry)===brand);
  const groupName=filterMenu('subgroup',available.map(e=>e.group),'Wszystkie typy');
  const filtered=available.filter(e=>!groupName || e.group===groupName);

  const list=filtered.filter(entry=>{

    const r=tankRange(entry);
    if (volume>0 && (!r || volume<r[0] || volume>r[1] || (r[2] && volume===r[1]))) return false;
    const text=simplify([entry.name,entry.latinName,entry.group,entry.group==='Mech' ? 'mchy' : '',entry.note,brandOf(entry),rangeCaption(entry),guideFor(entry)?.use].join(' '));
    return terms.every(t=>text.includes(t));
  }).sort((a,b)=>a.name.localeCompare(b.name,'pl',{numeric:true}));
  const info=kind==='kits'?'Wymiary zestawu mogą obejmować pokrywę. Po wybraniu modelu uzupełnij wodę netto.':
    isOwner?'Wybierasz dla „'+appData.name+'”.':'Katalog wszystkich akwariów';
  byId('library-info').textContent=list.length+' z '+entries.length+' · '+info+(equipment?' Filtr litrażu obejmuje tylko sprzęt z podanym zakresem.':'');
  byId('catalog').replaceChildren(...list.map(entry=>catalogTile(entry,false)));
  if (!list.length) byId('catalog').append(element('p','Brak pasujących pozycji.','muted'));
}
byId('subgroup').onchange=renderLibrary;
byId('manufacturer').onchange=renderLibrary;
byId('litre-filter').oninput=renderLibrary;
function assigned(kind) {
  const list=byId(kind);
  list.replaceChildren(...appData[kind].map(entry=>catalogTile(entry,true)));
  if (!list.childElementCount) list.append(element('p','Brak przypisanych pozycji.','muted'));
}
byId('kind').onchange=()=>{clearLibraryFilters();renderLibrary();};
byId('find').oninput=renderLibrary;
byId('new-entry').onclick=()=>entryEditor(byId('kind').value);
byId('get-products').onclick=byId('assign-product').onclick=()=>library('products');

function selectedProduct() {
  return appData.products.find(p=>String(p.id)===byId('product').value);
}
function getResult() {
  return labelAmount(...['amount','per','volume'].map(id=>byId(id).valueAsNumber));
}
function updateResult() {
  const result=getResult();
  const unit=byId('unit').value;
  const volume=byId('volume').valueAsNumber;
  const amount=byId('amount').valueAsNumber;
  const per=byId('per').valueAsNumber;
  const prefix=byId('basis').value==='net' && !appData.net?'Uzupełnij litry netto w ustawieniach akwarium.':'Uzupełnij proporcję i objętość wody.';
  byId('dose-result').textContent=result ? format(result)+' '+unit : '—';
  byId('formula').textContent=result ?
    format(amount)+' '+unit+' × '+litres(volume)+' / '+litres(per) : prefix;
  const fractional=['krople','tabletki','miarki','kapsułki'].includes(unit) && result && !Number.isInteger(result);
  byId('dose-notes').textContent=[selectedProduct()?.note,fractional?'Wynik ułamkowy. Sprawdź sposób odmierzania na etykiecie.':''].filter(Boolean).join(' · ');
  byId('record-dose').disabled=!result || !selectedProduct() || Boolean(fractional);
}
function syncVolume() {
  const basis=byId('basis').value;
  byId('volume').readOnly=basis==='net';
  byId('volume').value=basis==='manual'?'':appData[basis]||'';
  updateResult();
}
function useProduct() {
  const item=selectedProduct();
  byId('dose-card').replaceChildren(...(item?[infoBlock(item,true)]:[]));
  byId('amount').value=item?.amount||'';
  byId('unit').value=item?.unit||'ml';
  byId('per').value=item?.per||'';
  updateResult();
}
function renderDose() {
  const prev=selectedProduct();
  const entries=appData.products.map(p=>[p.id,p.name]);
  entries.push(['','Własna proporcja']);
  setOptions(byId('product'),entries,prev?.id);
  byId('dose-title').textContent=appData.name;
  syncVolume();
  useProduct();
  assigned('products');
}
byId('product').onchange=useProduct;
byId('basis').onchange=syncVolume;
for (const id of ['amount','unit','per','volume']) byId(id).oninput=updateResult;
byId('record-dose').onclick=()=>{
  const item=selectedProduct();
  if (!item || !getResult() || !isOwner) return;
  const description=item.name+' · '+byId('dose-result').textContent+' ('+byId('formula').textContent+')';
  const field=byId('maint-supplements');
  if ((field.value||byId('maint-notes').value) && !confirm('Dopisać do rozpoczętego formularza i zaktualizować liczbę litrów?')) return;
  field.value=[field.value,description].filter(Boolean).join(', ');
  byId('maint-liters').value=byId('basis').value==='change'?byId('volume').value:0;
  switchTab('maintenance');
  field.focus();
};

function stockGroup(status) {
  return appData.livestock.filter(item=>(item.status||'active')===status);
}
// Measure actual row heights so wrapped names and late font loads fit.
function sizeStockList(list) {
  const sixth=list.querySelectorAll('.stock-row')[5];
  const height=sixth.getBoundingClientRect().bottom-list.getBoundingClientRect().top+list.scrollTop;
  if (height>0) list.style.maxHeight=height+'px';
}
const stockObserver=new ResizeObserver(entries=>{
  const lists=new Set(entries.map(entry=>entry.target.parentElement));
  for (const list of lists) if (list?.isConnected) sizeStockList(list);
});
function drawStock() {
  stockObserver.disconnect();
  const section=element('section');
  const plants=element('section');
  const render=(panel,caption,items,animal)=>{
    const total=animal?items.reduce((sum,item)=>sum+item.count,0):items.length;
    const h=element('h3',caption,'a-row');
    h.append(element('span',total+(animal?' szt.':' poz.'),'accent'));
    panel.append(h);
    if (!items.length) panel.append(element('p','Brak wpisów','muted'));
    for (const item of items) {
      const row=element('div',null,'stock-row');
      row.append(speciesLabel(item));
      if (animal) row.append(element('b',item.count+' szt.'));
      panel.append(row);
    }
  };
  render(section,'W zbiorniku',stockGroup('active'),true);
  const plans=stockGroup('planned');
  if (plans.length) render(section,'Planowane',plans,true);
  render(plants,'Roślinność',appData.plants,false);
  byId('dashboard-livestock-summary').replaceChildren(section,plants);
  for (const panel of [section,plants]) {
    const rows=panel.querySelectorAll('.stock-row');
    if (rows.length<=6) continue;
    const heading=panel.firstElementChild;
    const list=element('div',null,'stock-scroll');
    list.tabIndex=0;
    list.setAttribute('role','region');
    list.setAttribute('aria-label',panel===plants?'Roślinność':'Obsada i plany');
    heading.insertBefore(element('small','Przewiń ↕','muted'),heading.lastElementChild);
    while (heading.nextSibling) list.append(heading.nextSibling);
    panel.append(list);
    sizeStockList(list);
    for (let i=0;i<6;i++) stockObserver.observe(rows[i]);
  }
}
byId('stock-open').onclick=()=>switchTab('tank');

function guideFor(item) {
  if (item?.kind!=='products') return null;
  return productGuides.find(g=>g.name===item.name);
}
function infoBlock(item,expanded=false) {
  const g=guideFor(item);
  const box=element('div',null,'product-info');
  if (expanded) box.append(element('strong',item.name,'accent'));
  if (!g) {
    box.append(element('p',item.amount && item.per?'Własna proporcja. Sprawdź etykietę wariantu.':'Brak danych katalogowych. Sprawdź ulotkę swojego preparatu.','muted'));
    return box;
  }
  box.append(element('p',g.use));
  if (g.warning) box.append(element('p',g.warning,'caution'));
  const detail=element('details');
  detail.open=expanded;
  detail.append(element('summary',g.dose?'Dawkowanie i źródła':'Sposób użycia i źródła'));
  detail.append(element('p',g.dose||'Brak potwierdzonej proporcji. Sprawdź instrukcję na opakowaniu.'));
  if (g.type==='secondary') detail.append(element('p','Sposób użycia z opisu sprzedawcy lub poradnika. Potwierdź go na etykiecie.','caution'));
  if (g.type==='label') detail.append(element('p','Sprawdź wersję ulotki dołączoną do opakowania.','muted'));
  if (g.type==='official') detail.append(element('p','Skrót instrukcji producenta. Porównaj z etykietą swojego wariantu.','muted'));
  for(const [label,url] of g.links) {
    const link=element('a',label+' ↗');
    link.href=url;
    link.target='_blank';
    link.rel='noopener noreferrer';
    detail.append(link);
  }
  box.append(detail);
  return box;
}

function editReading(row, key) {
  if (!isOwner || publishing || !appData.measurements.includes(row)) return;
  const meta = PARAM_META[key];
  const date = key === 'date';
  const label = meta ? [meta.label, meta.unit].filter(Boolean).join(' · ') : date ? 'Data pomiaru' : 'Notatka';
  const box = field('reading', label, row[key], date ? 'date' : 'text', date);
  const input = box.querySelector('input');
  const content = [box];
  if (meta) {
    input.inputMode = 'decimal';
    content.push(element('p','Puste pole oznacza brak pomiaru. Wpisz 0, jeśli wynik wynosi zero.','muted'));
  }
  if (date) input.max = '9999-12-31';
  openEditor('Edytuj pomiar · ' + row.date, content, ({reading}) => {
    if (!appData.measurements.includes(row) || publishing) throw Error('Otwórz pomiar ponownie.');
    let next = reading;
    if (meta) {
      next = reading === '' ? null : Number(reading.replace(',', '.'));
      if (reading && (!/^(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(reading) || !Number.isFinite(next)))
        throw Error('Wpisz liczbę nieujemną, np. 0,05.');
      if (key === 'ph' && next > 14) throw Error('Podaj pH od 0 do 14.');
    }
    row[key] = next;
    showToast('Zaktualizowano pomiar · ' + row.date);
  });
  if (!date) input.select();
}
