/* GameZone Events theme interactions. */
(function () {
	'use strict';
	var G = window.GZ || {}, B = window.GZB_GLOBAL || {};
	function $(id) { return document.getElementById(id); }
	function reduced() { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; }

	/* Toast */
	var toastTimer;
	function toast(msg) {
		var t = $('toast'); if (!t) return;
		t.textContent = msg; t.classList.add('show');
		clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2600);
	}
	window.gzToast = toast;

	/* Mobile nav */
	var burger = $('burger'), nav = $('mainnav');
	if (burger && nav) burger.addEventListener('click', function () { var o = nav.classList.toggle('open'); burger.setAttribute('aria-expanded', o ? 'true' : 'false'); });

	/* Hero carousel */
	var imgs = document.querySelectorAll('#heroSlides img'), dots = $('heroDots'), idx = 0, timer = null;
	if (imgs.length && dots) {
		imgs.forEach(function (_, i) {
			var b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', 'Hero photo ' + (i + 1));
			if (!i) b.className = 'on';
			b.addEventListener('click', function () { setHero(i); resetHero(); });
			dots.appendChild(b);
		});
	}
	function setHero(i) { idx = i; imgs.forEach(function (im, j) { im.classList.toggle('active', j === i); }); dots.querySelectorAll('button').forEach(function (d, j) { d.classList.toggle('on', j === i); }); }
	function resetHero() { if (timer) clearInterval(timer); if (!reduced() && imgs.length > 1) timer = setInterval(function () { setHero((idx + 1) % imgs.length); }, 5200); }
	resetHero();

	/* Reviews carousel */
	var rev = $('reviews');
	if (rev) {
		var list = []; try { list = JSON.parse(rev.getAttribute('data-reviews') || '[]'); } catch (e) {}
		var ri = 0, rt = null;
		var setRev = function (i) { if (!list.length) return; ri = (i + list.length) % list.length; $('revText').textContent = '“' + list[ri][0] + '”'; $('revWho').textContent = list[ri][1]; };
		var resetRev = function () { if (rt) clearInterval(rt); if (!reduced() && list.length > 1) rt = setInterval(function () { setRev(ri + 1); }, 6000); };
		if ($('revPrev')) $('revPrev').addEventListener('click', function () { setRev(ri - 1); resetRev(); });
		if ($('revNext')) $('revNext').addEventListener('click', function () { setRev(ri + 1); resetRev(); });
		resetRev();
	}

	/* Date modal with live availability check */
	var modal = $('dateModal');
	function openModal() {
		if (!modal) return;
		var hd = $('heroDate'); if (hd && hd.value) $('modalDate').value = hd.value;
		$('modalMsg').textContent = '';
		modal.classList.add('open');
		setTimeout(function () { $('modalDate').focus(); }, 50);
	}
	function closeModal() { if (modal) modal.classList.remove('open'); }
	document.addEventListener('click', function (e) { if (e.target.closest('[data-open-date]')) { e.preventDefault(); openModal(); } });
	if (modal) {
		$('modalClose').addEventListener('click', closeModal);
		modal.addEventListener('click', function (e) { if (e.target === modal) closeModal(); });
		document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeModal(); });
		$('modalGo').addEventListener('click', function () {
			var d = $('modalDate').value, occ = $('modalOcc').value, msg = $('modalMsg'), btn = this;
			if (!d) { msg.style.color = '#ff6b6b'; msg.textContent = 'Please pick a date first.'; return; }
			var go = function () {
				var url = new URL(B.book || G.book, window.location.href);
				url.searchParams.set('date', d); url.searchParams.set('occasion', occ);
				window.location.href = url.toString();
			};
			if (!B.ajax || !B.nonce) return go();
			btn.disabled = true; msg.style.color = 'var(--muted)'; msg.textContent = 'Checking…';
			var fd = new FormData(); fd.append('action', 'gzb_day'); fd.append('nonce', B.nonce); fd.append('date', d); fd.append('hours', B.hours || 2);
			fetch(B.ajax, { method: 'POST', body: fd, credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (r) {
				btn.disabled = false;
				if (!r.success || !r.data.date_ok) { msg.style.color = '#ff6b6b'; msg.textContent = 'Sorry — that date isn\'t available. Try another date.'; return; }
				var open = r.data.slots.filter(function (s) { return s.available; });
				var call = r.data.slots.some(function (s) { return s.reason === 'notice'; });
				if (!open.length) { msg.style.color = '#ffc531'; msg.textContent = call ? 'That date is too soon to book online — please call us.' : 'That date is fully booked. Try another date.'; return; }
				msg.style.color = 'var(--lime)';
				msg.textContent = '✓ ' + open.length + ' start time' + (open.length > 1 ? 's' : '') + ' open (' + open.slice(0, 3).map(function (s) { return s.label; }).join(', ') + (open.length > 3 ? '…' : '') + '). Taking you to booking…';
				setTimeout(go, 900);
			}).catch(function () { btn.disabled = false; go(); });
		});
	}

	/* Cart badge */
	function setBadge(n) { var b = $('cartBadge'); if (b && n != null) b.textContent = n; }
	function applyFragments(fr) {
		if (!fr) return;
		var html = fr['span.gz-cart-count'];
		if (html) { var m = html.match(/>(\d+)</); if (m) setBadge(m[1]); }
		document.body.dispatchEvent(new CustomEvent('wc_fragments_refreshed'));
	}

	/* Add to cart (AJAX) */
	document.addEventListener('click', function (e) {
		var btn = e.target.closest('[data-add]');
		if (!btn) return;
		e.preventDefault();
		if (!G.wcAjax) { toast('Shop is not set up yet.'); return; }
		if (btn.classList.contains('btn-added')) { window.location.href = G.cartUrl; return; }
		btn.classList.add('loading');
		var fd = new FormData(); fd.append('product_id', btn.getAttribute('data-add')); fd.append('quantity', 1);
		fetch(G.wcAjax.replace('%%endpoint%%', 'add_to_cart'), { method: 'POST', body: fd, credentials: 'same-origin' })
			.then(function (r) { return r.json(); })
			.then(function (r) {
				btn.classList.remove('loading');
				if (!r || r.error) { toast('Could not add that item. Please try again.'); return; }
				applyFragments(r.fragments);
				btn.textContent = '✓ Added — view cart'; btn.classList.add('btn-added');
				var name = btn.closest('.card') && btn.closest('.card').querySelector('h3');
				toast('Added to cart: ' + (name ? name.textContent.trim() : 'item'));
			})
			.catch(function () { btn.classList.remove('loading'); toast('Network error — please try again.'); });
	});

	/* Bundle (Events page): add rentals, then go pick a date */
	var bundle = $('bundleBtn');
	if (bundle) bundle.addEventListener('click', function () {
		var ids = (bundle.getAttribute('data-ids') || '').split(',').filter(Boolean), next = bundle.getAttribute('data-next');
		if (!ids.length || !B.wcAjax) { window.location.href = next; return; }
		bundle.classList.add('loading'); bundle.textContent = 'Adding…';
		var fd = new FormData(); fd.append('nonce', B.nonce); ids.forEach(function (id) { fd.append('ids[]', id); });
		fetch(B.wcAjax.replace('%%endpoint%%', 'gzb_add_items'), { method: 'POST', body: fd, credentials: 'same-origin' })
			.then(function (r) { return r.json(); })
			.then(function (r) { if (r && r.success) setBadge(r.data.count); toast('Rentals added — now pick your truck date'); setTimeout(function () { window.location.href = next; }, 700); })
			.catch(function () { window.location.href = next; });
	});

	/* Rentals filter / search / sort */
	var grid = $('rentGrid');
	if (grid) {
		var cur = grid.getAttribute('data-initial') || 'all';
		var cards = Array.prototype.slice.call(grid.querySelectorAll('.card'));
		var search = $('rentSearch'), sort = $('rentSort'), chips = $('rentChips'), empty = $('rentEmpty');
		var render = function () {
			var q = (search.value || '').trim().toLowerCase(), s = sort.value, shown = 0;
			var list = cards.slice();
			if (s === 'low') list.sort(function (a, b) { return a.dataset.price - b.dataset.price; });
			else if (s === 'high') list.sort(function (a, b) { return b.dataset.price - a.dataset.price; });
			else list.sort(function (a, b) { return a.dataset.pop - b.dataset.pop; });
			list.forEach(function (c) {
				var ok = (cur === 'all' || c.dataset.cat === cur) && (!q || c.dataset.name.indexOf(q) > -1);
				c.style.display = ok ? '' : 'none'; if (ok) shown++;
				grid.appendChild(c);
			});
			empty.style.display = shown ? 'none' : 'block';
		};
		search.addEventListener('input', render);
		sort.addEventListener('change', render);
		chips.addEventListener('click', function (e) {
			var b = e.target.closest('[data-chip]'); if (!b) return;
			cur = b.getAttribute('data-chip');
			chips.querySelectorAll('[data-chip]').forEach(function (x) { x.classList.toggle('on', x === b); });
			try { var u = new URL(window.location.href); if (cur === 'all') u.searchParams.delete('cat'); else u.searchParams.set('cat', cur); history.replaceState(null, '', u.toString()); } catch (ex) {}
			render();
		});
		$('rentReset').addEventListener('click', function () {
			search.value = ''; cur = 'all';
			chips.querySelectorAll('[data-chip]').forEach(function (x) { x.classList.toggle('on', x.getAttribute('data-chip') === 'all'); });
			render();
		});
		render();
	}
})();
