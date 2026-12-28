// mind-os — js/theme-boot.js: applies the saved theme before first paint (loaded in <head>).
try{var _p=JSON.parse(localStorage.getItem('mind-os.prefs')||'{}');if(_p.theme==='light')document.documentElement.setAttribute('data-theme','light');}catch(e){}
