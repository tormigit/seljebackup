(function () {
  var cfg = window.swpbAdmin || {};
  var S = cfg.strings || {};

  function onReady(fn) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', fn);
    } else {
      fn();
    }
  }

  function api(method, path, body) {
    return fetch(cfg.restUrl + path, {
      method: method,
      credentials: 'same-origin',
      headers: {
        'X-WP-Nonce': cfg.nonce,
        'Content-Type': 'application/json'
      },
      body: body ? JSON.stringify(body) : undefined
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) {
          var err = new Error((data && data.message) || S.requestFailed || 'Request failed');
          err.data = data;
          throw err;
        }
        return data;
      });
    });
  }

  function copyText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', 'readonly');
        ta.style.position = 'fixed';
        ta.style.top = '-1000px';
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        ok ? resolve() : reject(new Error('copy_failed'));
      } catch (e) {
        reject(e);
      }
    });
  }

  /* ── Backup now + progress ───────────────────────────────────── */

  function initBackupNow() {
    var box = document.getElementById('swpb-backup-now');
    if (!box) return;

    var controls = box.querySelector('.swpb-backup-now__controls');
    var progress = document.getElementById('swpb-progress');
    var label = document.getElementById('swpb-progress-label');
    var fill = document.getElementById('swpb-progress-fill');
    var bar = progress.querySelector('[role="progressbar"]');
    var log = document.getElementById('swpb-progress-log');
    var hint = document.getElementById('swpb-progress-hint');
    var result = document.getElementById('swpb-result');
    var startBtn = document.getElementById('swpb-start');
    var cancelBtn = document.getElementById('swpb-cancel');
    var typeSel = document.getElementById('swpb-type');
    var timer = null;
    var jobId = null;

    function showRunning(running) {
      controls.hidden = running;
      progress.hidden = !running;
    }

    function render(status) {
      var job = status && status.job;
      if (!job) return;
      var pausing = status.running && job.pause_until && job.pause_until > Date.now() / 1000;
      label.textContent = (job.label || '') + (pausing ? ' ' + (S.pausing || '') : '');
      fill.style.width = (job.progress || 0) + '%';
      bar.setAttribute('aria-valuenow', job.progress || 0);
      log.textContent = job.log_tail || '';
      log.scrollTop = log.scrollHeight;
      // A long gap between updates means background requests are blocked -- unless it's a low-impact pause.
      var stale = !pausing && status.running && job.updated && Date.now() / 1000 - job.updated > 20 + (job.pause_until ? 30 : 0);
      if (job.last_source === 'browser' || stale) {
        hint.hidden = false;
        hint.textContent = S.leaveWarning || '';
      }
    }

    function finish(status) {
      var job = status.job || {};
      showRunning(false);
      result.hidden = false;
      result.className = 'swpb-result';
      result.textContent = '';
      var text;
      if (job.status === 'done' && job.warnings && job.warnings.length) {
        result.classList.add('is-warning');
        text = S.doneWarnings + ' ' + job.warnings.join(' ');
      } else if (job.status === 'done') {
        text = S.done;
      } else if (job.status === 'cancelled') {
        result.classList.add('is-warning');
        text = S.cancelled;
      } else {
        result.classList.add('is-error');
        text = S.failed + ' ' + (job.error || '');
      }
      result.appendChild(document.createTextNode(text + ' '));
      if (job.status === 'done') {
        var a = document.createElement('a');
        a.href = cfg.backupsUrl;
        a.textContent = S.viewBackups;
        result.appendChild(a);
      }
    }

    function poll() {
      api('GET', '/admin/progress').then(function (status) {
        render(status);
        if (status.running) {
          timer = window.setTimeout(poll, 2500);
        } else if (status.job && (!jobId || status.job.id === jobId)) {
          finish(status);
        }
      }).catch(function () {
        timer = window.setTimeout(poll, 5000);
      });
    }

    startBtn.addEventListener('click', function () {
      startBtn.disabled = true;
      result.hidden = true;
      label.textContent = S.starting;
      fill.style.width = '0%';
      log.textContent = '';
      hint.hidden = true;
      showRunning(true);
      api('POST', '/admin/backup', { type: typeSel.value }).then(function (data) {
        jobId = data.id;
        startBtn.disabled = false;
        window.clearTimeout(timer);
        timer = window.setTimeout(poll, 1500);
      }).catch(function (err) {
        startBtn.disabled = false;
        showRunning(false);
        result.hidden = false;
        result.className = 'swpb-result is-error';
        result.textContent = err.message;
      });
    });

    cancelBtn.addEventListener('click', function () {
      if (!window.confirm(S.cancelConfirm)) return;
      cancelBtn.disabled = true;
      api('POST', '/admin/cancel').then(function (status) {
        cancelBtn.disabled = false;
        if (!status.running) {
          window.clearTimeout(timer);
          finish(status);
        }
      }).catch(function () {
        cancelBtn.disabled = false;
      });
    });

    if (box.getAttribute('data-running') === '1') {
      poll();
    }
  }

  /* ── Tests (storage + loopback) ──────────────────────────────── */

  function setResult(el, ok, message) {
    if (!el) return;
    el.textContent = message;
    el.classList.remove('is-ok', 'is-error');
    el.classList.add(ok ? 'is-ok' : 'is-error');
  }

  function initTests() {
    document.querySelectorAll('.swpb-test-dest').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-dest');
        var targets = document.querySelectorAll('[data-test-result="' + id + '"]');
        targets.forEach(function (t) { t.textContent = S.testing; t.classList.remove('is-ok', 'is-error'); });
        btn.disabled = true;
        api('POST', '/admin/destinations/' + encodeURIComponent(id) + '/test').then(function (data) {
          targets.forEach(function (t) { setResult(t, !!data.ok, data.message || ''); });
        }).catch(function (err) {
          targets.forEach(function (t) { setResult(t, false, err.message); });
        }).then(function () {
          btn.disabled = false;
        });
      });
    });

    var loop = document.getElementById('swpb-loopback');
    if (loop) {
      loop.addEventListener('click', function () {
        var out = document.getElementById('swpb-loopback-result');
        out.textContent = S.testing;
        loop.disabled = true;
        api('POST', '/admin/loopback').then(function (data) {
          setResult(out, !!data.ok, data.message || '');
        }).catch(function (err) {
          setResult(out, false, err.message);
        }).then(function () {
          loop.disabled = false;
        });
      });
    }
  }

  /* ── Copy buttons ────────────────────────────────────────────── */

  function initCopy() {
    document.querySelectorAll('.swpb-copy').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var target = document.getElementById(btn.getAttribute('data-copy-target'));
        if (!target) return;
        copyText(target.textContent.trim()).then(function () {
          var original = btn.textContent;
          btn.textContent = S.copied || 'Copied';
          window.setTimeout(function () { btn.textContent = original; }, 1200);
        });
      });
    });
  }

  /* ── Documentation modal ─────────────────────────────────────── */

  function initReadme() {
    var modal = document.getElementById('swpb-readme-modal');
    var open = document.getElementById('swpb-open-readme');
    var close = document.getElementById('swpb-readme-close');
    if (!modal || !open) return;

    function hide() { modal.style.display = 'none'; }
    open.addEventListener('click', function (e) {
      e.preventDefault();
      modal.style.display = 'flex';
      close.focus();
    });
    close.addEventListener('click', hide);
    modal.addEventListener('click', function (e) {
      if (e.target === modal) hide();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') hide();
    });
  }

  /* ── What takes up space? ────────────────────────────────────── */

  function formatBytes(bytes) {
    var units = ['B', 'KB', 'MB', 'GB', 'TB'];
    var i = 0;
    var value = bytes;
    while (value >= 1024 && i < units.length - 1) {
      value /= 1024;
      i++;
    }
    return (i === 0 ? value : value.toFixed(value >= 100 ? 0 : 1)) + ' ' + units[i];
  }

  function fmt(template, a, b) {
    return String(template).replace('%1$s', a).replace('%2$s', b).replace('%s', a);
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function initSpace() {
    var box = document.getElementById('swpb-space');
    if (!box) return;

    var T = cfg.space || {};
    var R = T.reasons || {};
    var runBtn = document.getElementById('swpb-space-run');
    var status = document.getElementById('swpb-space-status');
    var result = document.getElementById('swpb-space-result');
    var report = null;
    var expanded = null;

    function reasonKey(item) {
      if (item.reason === 'scope' && /^(wp-admin|wp-includes)(\/|$)/.test(item.path)) return 'core';
      return item.reason;
    }

    function setExcluded(kind, name, exclude) {
      if (exclude) {
        var question = (kind === 'path' && /(^|\/)uploads$/.test(name)) ? T.confirmUploads : T.confirmExclude;
        if (!window.confirm(question + '\n\n' + name)) return;
      }
      api('POST', '/admin/exclude', { kind: kind, name: name, skip: exclude }).then(function (data) {
        report = data.report;
        render();
      }).catch(function (err) {
        window.alert(err.message);
      });
    }

    function statusCell(item, kind) {
      var cell = el('td', 'swpb-space__status');
      var key = kind === 'table' ? (item.core && !item.reason ? 'coreTable' : item.reason) : reasonKey(item);
      if (key) {
        var badgeClass = (key === 'coreTable') ? 'swpb-badge swpb-badge--ok' : 'swpb-badge';
        cell.appendChild(el('span', badgeClass, R[key] || key));
      } else {
        cell.appendChild(el('span', 'swpb-badge swpb-badge--ok', T.included));
      }

      var canInclude = kind === 'table'
        ? item.reason === 'custom'
        : (item.reason === 'custom' && report.custom_paths.indexOf(item.path) !== -1);
      var canExclude = kind === 'table'
        ? (!item.reason && !item.core)
        : (!item.reason && item.path !== '' && item.path !== report.content_prefix);

      if (canInclude || canExclude) {
        var btn = el('button', 'button-link swpb-space__action', canInclude ? T.include : T.skip);
        btn.type = 'button';
        btn.addEventListener('click', function () {
          setExcluded(kind === 'table' ? 'table' : 'path', kind === 'table' ? item.name : item.path, !canInclude);
        });
        cell.appendChild(document.createTextNode(' '));
        cell.appendChild(btn);
      }
      return cell;
    }

    function barCell(bytes, total) {
      var cell = el('td', 'swpb-space__bar');
      var bar = el('span', 'swpb-space__barfill');
      bar.style.width = Math.max(0.5, Math.min(100, total ? bytes / total * 100 : 0)) + '%';
      cell.appendChild(bar);
      return cell;
    }

    function buildTree() {
      var nodes = {};
      report.folders.forEach(function (f) {
        nodes[f.path] = { path: f.path, bytes: f.bytes, files: f.files, reason: f.reason, children: [] };
      });
      Object.keys(nodes).forEach(function (path) {
        if (path === '') return;
        var slash = path.lastIndexOf('/');
        var parent = slash === -1 ? '' : path.slice(0, slash);
        if (nodes[parent]) nodes[parent].children.push(nodes[path]);
      });
      Object.keys(nodes).forEach(function (path) {
        nodes[path].children.sort(function (a, b) { return b.bytes - a.bytes; });
      });
      return nodes;
    }

    function folderRows(tbody, node, depth, total) {
      node.children.forEach(function (child) {
        var tr = el('tr', child.reason ? 'is-skipped' : '');
        var nameCell = el('td', 'swpb-space__name');
        nameCell.style.paddingLeft = (8 + depth * 18) + 'px';
        if (child.children.length) {
          var open = expanded.has(child.path);
          var toggle = el('button', 'button-link swpb-space__toggle', open ? '▾' : '▸');
          toggle.type = 'button';
          toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
          toggle.setAttribute('aria-label', T.toggle + ': ' + child.path);
          toggle.addEventListener('click', function () {
            if (expanded.has(child.path)) expanded.delete(child.path); else expanded.add(child.path);
            render();
          });
          nameCell.appendChild(toggle);
        } else {
          nameCell.appendChild(el('span', 'swpb-space__toggle-spacer'));
        }
        nameCell.appendChild(el('span', '', child.path.split('/').pop() + '/'));
        tr.appendChild(nameCell);
        tr.appendChild(barCell(child.bytes, total));
        tr.appendChild(el('td', 'swpb-space__size', formatBytes(child.bytes)));
        tr.appendChild(el('td', 'swpb-muted', (child.files === 1 ? T.oneFile : fmt(T.files, child.files.toLocaleString()))));
        tr.appendChild(statusCell(child, 'path'));
        tbody.appendChild(tr);

        if (child.children.length && expanded.has(child.path)) {
          folderRows(tbody, child, depth + 1, total);
          var rest = child.bytes - child.children.reduce(function (sum, c) { return sum + c.bytes; }, 0);
          if (rest > 0) {
            var restRow = el('tr', 'swpb-space__rest');
            var restName = el('td', 'swpb-muted', T.otherFiles);
            restName.style.paddingLeft = (8 + (depth + 1) * 18 + 18) + 'px';
            restRow.appendChild(restName);
            restRow.appendChild(barCell(rest, total));
            restRow.appendChild(el('td', 'swpb-space__size', formatBytes(rest)));
            restRow.appendChild(el('td'));
            restRow.appendChild(el('td'));
            tbody.appendChild(restRow);
          }
        }
      });
    }

    function section(title) {
      result.appendChild(el('h3', 'swpb-space__heading', title));
      var table = el('table', 'widefat striped swpb-space__table');
      var tbody = el('tbody');
      table.appendChild(tbody);
      result.appendChild(table);
      return tbody;
    }

    function render() {
      result.textContent = '';
      if (!report) return;
      var nodes = buildTree();
      var root = nodes[''];
      var total = root ? root.bytes : report.bytes;
      if (expanded === null) {
        expanded = new Set([report.content_prefix]);
      }

      status.textContent = fmt(T.analyzed, new Date(report.generated * 1000).toLocaleString());
      runBtn.textContent = T.reanalyze;

      var summary = el('div', 'swpb-space__summary');
      [
        [T.siteSize, formatBytes(report.bytes) + ' · ' + fmt(T.files, report.files.toLocaleString())],
        [T.inBackup, '≈ ' + formatBytes(report.backup_bytes) + ' (' + T.beforeCompression + ')'],
        [T.database, formatBytes((report.db_stats && report.db_stats.db_size) || 0)]
      ].forEach(function (pair) {
        var stat = el('div', 'swpb-space__stat');
        stat.appendChild(el('span', 'swpb-space__stat-label', pair[0]));
        stat.appendChild(el('strong', '', pair[1]));
        summary.appendChild(stat);
      });
      result.appendChild(summary);

      if (report.tips && report.tips.length) {
        var tips = el('div', 'swpb-space__tips');
        tips.appendChild(el('strong', '', T.tips));
        var ul = el('ul');
        report.tips.forEach(function (tip) { ul.appendChild(el('li', '', tip)); });
        tips.appendChild(ul);
        result.appendChild(tips);
      }

      if (root) folderRows(section(T.folders), root, 0, total);

      var filesBody = section(T.largestFiles);
      report.top_files.forEach(function (file) {
        var tr = el('tr', file.reason ? 'is-skipped' : '');
        tr.appendChild(el('td', 'swpb-space__name swpb-space__path', file.path));
        tr.appendChild(barCell(file.bytes, total));
        tr.appendChild(el('td', 'swpb-space__size', formatBytes(file.bytes)));
        tr.appendChild(statusCell(file, 'path'));
        filesBody.appendChild(tr);
      });

      var dbTotal = (report.db_stats && report.db_stats.db_size) || 1;
      var tablesBody = section(T.tables);
      report.tables.forEach(function (table) {
        var tr = el('tr', table.reason ? 'is-skipped' : '');
        tr.appendChild(el('td', 'swpb-space__name swpb-space__path', table.name));
        tr.appendChild(barCell(table.size, dbTotal));
        tr.appendChild(el('td', 'swpb-space__size', formatBytes(table.size)));
        tr.appendChild(el('td', 'swpb-muted', fmt(T.rows, Number(table.rows).toLocaleString())));
        tr.appendChild(statusCell(table, 'table'));
        tablesBody.appendChild(tr);
      });
    }

    function step(restart) {
      api('POST', '/admin/size-report', { restart: restart }).then(function (data) {
        if (data.done) {
          report = data.report;
          runBtn.disabled = false;
          render();
          return;
        }
        status.textContent = fmt(T.analyzing, Number(data.files).toLocaleString(), formatBytes(data.bytes));
        step(false);
      }).catch(function () {
        runBtn.disabled = false;
        status.textContent = T.failed;
      });
    }

    runBtn.addEventListener('click', function () {
      runBtn.disabled = true;
      status.textContent = fmt(T.analyzing, '0', formatBytes(0));
      step(true);
    });

    api('GET', '/admin/size-report').then(function (data) {
      if (data.report) {
        report = data.report;
        render();
      }
    }).catch(function () {});
  }

  onReady(function () {
    initSpace();
    initBackupNow();
    initTests();
    initCopy();
    initReadme();
  });
})();
