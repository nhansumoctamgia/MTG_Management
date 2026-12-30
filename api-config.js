// Select the API environment from the URL, saved override, or current host.
// Local development uses the development deployment; hosted deployments use production.
(function initApiConfig() {
  const API_ENVIRONMENTS = {
    production: {
      apiUrl: 'https://script.google.com/macros/s/AKfycbzSb24amh9pwqEN6s95AOUba6re6PERnDDAK8xR8pomiiLTOOwi8wePxuXgUr6SOjOM/exec',
      attendanceApiUrl: 'https://script.google.com/macros/s/AKfycbz4ndlE46ikacgrWdhT-4PwQPDCh8JwSS_83PgM8LupiphixTDU9FdFMUdYkJGZXz_z/exec'
    },
    development: {
      apiUrl: 'https://script.google.com/macros/s/AKfycby7zLYadUxpI4K24fBOjzxeqDL6eaPTCyc3hNj9F4X8mjpThcZm2dbu4PifAJ1-gTr3vA/exec',
      attendanceApiUrl: 'https://script.google.com/macros/s/AKfycbz4ndlE46ikacgrWdhT-4PwQPDCh8JwSS_83PgM8LupiphixTDU9FdFMUdYkJGZXz_z/exec'
    }
  };

  const params = new URLSearchParams(window.location.search);
  const requestedEnvironment = String(params.get('api_env') || '').trim().toLowerCase();
  let savedEnvironment = '';

  try {
    savedEnvironment = String(localStorage.getItem('mtg_api_environment') || '').trim().toLower();
  } catch (_) {}

  let environment = 'production';
  if (requestedEnvironment === 'production' || requestedEnvironment === 'development') {
    environment = requestedEnvironment;
    try {
      localStorage.setItem('mtg_api_environment', environment);
    } catch (_) {}
  } else if (savedEnvironment === 'production' || savedEnvironment === 'development') {
    environment = savedEnvironment;
  } else if (['localhost', '127.0.0.1', '::1'].includes(window.location.hostname) || window.location.protocol === 'file:') {
    environment = 'development';
  }

  window.MTG_API_CONFIG = {
    environment,
    ...API_ENVIRONMENTS[environment]
  };
})();
