/**
 * Runs before paint to apply theme / motion / text-size preferences from the
 * local store, avoiding a flash of the wrong theme. First-party inline script.
 */
const code = `(function(){try{var s=JSON.parse(localStorage.getItem('pv:state:v1')||'{}').settings||{};var r=document.documentElement;var t=s.theme||'system';var d=t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);r.dataset.theme=d?'dark':'light';if(s.motion==='reduce')r.dataset.motion='reduce';if(s.haptics===false)r.dataset.haptics='off';if(s.textScale&&s.textScale!==1)r.style.fontSize=(s.textScale*100)+'%';}catch(e){document.documentElement.dataset.theme='light'}})();`;

export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: code }} />;
}
