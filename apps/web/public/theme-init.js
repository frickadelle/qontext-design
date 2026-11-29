try {
  if (localStorage.getItem('qontext-theme') === 'dark') {
    document.documentElement.classList.add('dark');
  }
} catch {}
