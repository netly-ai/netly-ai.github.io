(() => {
  const form = document.querySelector('[data-contact-form] form');
  if (!form) return;
  const root=form.closest('[data-contact-form]');
  const endpoint=root.dataset.endpoint;
  const status=root.querySelector('[data-contact-status]');
  const catalog=JSON.parse(document.querySelector('#nepal-catalog')?.textContent || '{"provinces":[],"districts":[]}');
  const province=form.elements.province, district=form.elements.district;
  for (const p of catalog.provinces || []) { const o=document.createElement('option');o.value=p.id;o.textContent=p.label || p.name_en;province.append(o); }
  function fillDistricts() {
    const selected=province.value; const keep=district.value; district.replaceChildren(new Option('Choose a district',''));
    for (const d of catalog.districts || []) if(!selected || d.province_id===selected) {const o=new Option(d.label || d.name_en,d.id);district.add(o);}
    if ([...district.options].some(o=>o.value===keep)) district.value=keep;
  }
  province.addEventListener('change',fillDistricts);fillDistricts();
  window.addEventListener('netly:language',e=>{
    const ne=e.detail.language==='ne';
    for(const el of form.querySelectorAll('option[data-ne]')) el.textContent=ne?el.dataset.ne:el.value;
  });
  form.addEventListener('submit',async event=>{
    event.preventDefault();status.textContent='';
    if(!form.reportValidity())return;
    if(!endpoint){status.textContent='The request service is not configured yet. Please contact us through the website contact page.';return;}
    const data=Object.fromEntries(new FormData(form));
    if(data.website)return;
    delete data.website; data.consent=Boolean(data.consent);
    const button=form.querySelector('button[type=submit]');button.disabled=true;
    try {
      const response=await fetch(endpoint,{method:'POST',mode:'cors',credentials:'omit',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
      if(!response.ok)throw new Error('submission failed');
      status.textContent='Request received. A receipt email is on its way.';form.reset();fillDistricts();
    } catch (_) { status.textContent='We could not send your request. Please try again later.'; }
    finally {button.disabled=false;}
  });
})();
