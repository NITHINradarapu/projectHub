// Page behaviour for Project Hub. Kept in one file (no inline scripts) so the
// Content Security Policy can block inline JavaScript.
(function () {
  'use strict';

  // Ask before destructive actions: <form data-confirm="Delete this project?">
  document.querySelectorAll('form[data-confirm]').forEach(function (form) {
    form.addEventListener('submit', function (event) {
      if (!window.confirm(form.dataset.confirm)) {
        event.preventDefault();
      }
    });
  });

  // Bootstrap client-side form validation
  document.querySelectorAll('.needs-validation').forEach(function (form) {
    form.addEventListener('submit', function (event) {
      if (!form.checkValidity()) {
        event.preventDefault();
        event.stopPropagation();
      }
      form.classList.add('was-validated');
    }, false);
  });

  // Tech stack tag input on the new/edit project forms
  var techInput = document.querySelector('#techStack');
  if (techInput && window.Tagify) {
    new window.Tagify(techInput, { dropdown: { enabled: 0 } });
  }

  // Discussion page
  var feed = document.getElementById('discussionContainer');
  if (feed) {
    // Show times and day separators in the reader's time zone, not the server's
    var timeFormat = { hour: 'numeric', minute: '2-digit' };
    var dayFormat = { weekday: 'short', month: 'short', day: 'numeric' };
    var today = new Date();
    var yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    var dayLabel = function (d) {
      if (d.toDateString() === today.toDateString()) return 'Today';
      if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
      return d.toLocaleDateString(undefined, dayFormat);
    };

    var lastDay = null;
    feed.querySelectorAll('[data-message]').forEach(function (message) {
      var time = message.querySelector('time[datetime]');
      if (!time) return;
      var date = new Date(time.getAttribute('datetime'));
      time.textContent = date.toLocaleTimeString(undefined, timeFormat);
      var label = dayLabel(date);
      if (label !== lastDay) {
        var separator = document.createElement('div');
        separator.className = 'text-center my-3';
        var badge = document.createElement('span');
        badge.className = 'badge bg-surface-subtle border text-muted font-mono small px-2 py-1';
        badge.textContent = label;
        separator.appendChild(badge);
        message.parentNode.insertBefore(separator, message);
        lastDay = label;
      }
    });
    // Remove the server-rendered separators (UTC) now that local ones exist
    feed.querySelectorAll('[data-day-separator]').forEach(function (el) { el.remove(); });

    if (feed.dataset.scrollBottom === 'true') {
      feed.scrollTop = feed.scrollHeight;
    }

    var textarea = document.getElementById('messageInput');
    var charCount = document.getElementById('charCount');
    if (textarea) {
      textarea.addEventListener('input', function () {
        if (charCount) charCount.textContent = textarea.value.length;
      });
      textarea.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          if (textarea.value.trim()) {
            textarea.closest('form').requestSubmit();
          }
        }
      });
    }
  }
})();
