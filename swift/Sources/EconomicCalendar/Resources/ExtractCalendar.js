() => {
    // Count the *filled* importance stars inside one cell.
    // investing.com renders the importance column as inline <svg> icons in
    // its legacy markup and as <span class="icon-star-filled …"> in the
    // current one — so classify by class, not by element type. A filled star
    // carries `opacity-60`, an empty one `opacity-20`.
    // Returns the number of filled stars, or null when the cell holds no
    // recognizable star markup at all (the site's rendering changed).
    const countFilledStars = (scope) => {
        if (!scope) return null;
        let candidates = scope.querySelectorAll('svg, [class*="icon-star"], [class*="bull"]');
        // No recognizable star markup in this cell: fall back to any element
        // carrying an opacity class (the site's convention for filled stars).
        if (candidates.length === 0) {
            candidates = scope.querySelectorAll('[class*="opacity-"]');
        }
        if (candidates.length === 0) return null;
        let filled = 0;
        const unknownOpacities = [];
        candidates.forEach(el => {
            const cls = el.getAttribute('class') || '';
            const parentCls = el.parentElement ? (el.parentElement.getAttribute('class') || '') : '';
            if (cls.includes('opacity-60') || parentCls.includes('opacity-60')) { filled++; return; }
            if (cls.includes('opacity-20') || parentCls.includes('opacity-20')) return;
            const fill = el.getAttribute('fill') || '';
            if (fill && fill !== 'none' && fill !== 'transparent' && fill !== '#86868b' && fill !== 'gray') { filled++; return; }
            const m = cls.match(/opacity-(\d+)/);
            unknownOpacities.push(m ? parseInt(m[1], 10) : null);
        });
        // Unknown markup: the most opaque stars are the filled ones.
        if (filled === 0 && unknownOpacities.length > 0) {
            const known = unknownOpacities.filter(v => v !== null);
            if (known.length > 0) {
                const max = Math.max.apply(null, known);
                filled = known.filter(v => v === max).length;
            }
        }
        return filled;
    };

    const rows = [];
    const tables = document.querySelectorAll('table');
    if (!tables.length) return rows;

    // Find the calendar table
    let bestTable = null;
    let bestCount = 0;
    tables.forEach(t => {
        const c = t.querySelectorAll('tr').length;
        const isDataTable = t.className.includes('datatable-v2');
        if (isDataTable && c > bestCount) {
            bestCount = c;
            bestTable = t;
        }
    });
    if (!bestTable) {
        tables.forEach(t => {
            const c = t.querySelectorAll('tr').length;
            if (c > bestCount) {
                bestCount = c;
                bestTable = t;
            }
        });
    }
    if (!bestTable) return rows;

    let currentDate = '';
    const allRows = bestTable.querySelectorAll('tr');

    for (let ri = 0; ri < allRows.length; ri++) {
        const tr = allRows[ri];
        const tds = tr.querySelectorAll('td');

        // Date separator: single td with colspan
        if (tds.length === 1 && tds[0].getAttribute('colspan')) {
            const dateText = (tds[0].textContent || '').trim();
            // Both English orders: "Saturday, December 5, 2026" (www) and
            // "Saturday, 5 December 2026" (uk).
            if (dateText && /[A-Z][a-z]+,\s*(?:[A-Z][a-z]+\s+\d{1,2}|\d{1,2}\s+[A-Z][a-z]+),?\s+\d{4}/.test(dateText)) {
                currentDate = dateText;
            }
            continue;
        }

        if (tds.length < 8) continue;

        // Time: cell[1] (desktop) or cell[0] (mobile)
        let timeText = (tds[1]?.textContent || '').trim();
        if (!timeText || timeText.length < 4) {
            const mobileText = (tds[0]?.textContent || '').trim();
            const m = mobileText.match(/(\d{1,2}:\d{2})/);
            if (m) timeText = m[1];
        }
        if (timeText) {
            const tm = timeText.match(/(\d{1,2}:\d{2})/);
            if (tm) timeText = tm[1];
        }

        // Country code: cell[2] (desktop) - check img alt/text
        let countryCode = '';
        const ccCell = tds[2];
        if (ccCell) {
            // Check for img with alt/title
            const flagImg = ccCell.querySelector('img');
            if (flagImg) {
                countryCode = (flagImg.getAttribute('alt') || flagImg.getAttribute('title') || '').trim();
            }
            // Check text content
            if (!countryCode || countryCode.length !== 2) {
                const txt = (ccCell.textContent || '').trim();
                const mm = txt.match(/([A-Z]{2,3})/);
                if (mm) countryCode = mm[1];
            }
        }
        // Fallback to mobile cell
        if (!countryCode || countryCode.length < 2) {
            const mobileText = (tds[0]?.textContent || '').trim();
            const m = mobileText.match(/\d{1,2}:\d{2}\s*([A-Z]{2,3})/);
            if (m) countryCode = m[1];
        }
        if (countryCode === 'EUR') countryCode = 'EU';

        // Event name and URL from <a> in cell[3]
        const evCell = tds[3];
        let eventName = '';
        let eventUrl = '';
        const eventLink = evCell ? evCell.querySelector('a') : null;
        if (eventLink) {
            eventName = (eventLink.textContent || '').trim();
            eventUrl = eventLink.getAttribute('href') || '';
        }
        if (!eventName && evCell) {
            const fullText = (evCell.textContent || '').trim();
            const actIdx = fullText.search(/Act:|Forecast:|Previous:|Actual:/i);
            eventName = actIdx > 0 ? fullText.substring(0, actIdx).trim() : fullText;
        }
        eventName = eventName.replace(/\s+/g, ' ').trim();
        // Make URL absolute if relative
        if (eventUrl && !eventUrl.startsWith('http')) {
            eventUrl = 'https://www.investing.com' + (eventUrl.startsWith('/') ? '' : '/') + eventUrl;
        }

        // Importance: count filled stars in cell[4] (mobile cell as fallback).
        // bull = 0 means "importance markup not recognized" — the Swift side
        // reports it instead of silently showing every event as one star.
        let bullCount = countFilledStars(tds[4]);
        if (bullCount === null) bullCount = countFilledStars(tds[0]);
        if (bullCount === null) bullCount = 0;
        else if (bullCount === 0) bullCount = 1;
        if (bullCount > 3) bullCount = 3;

        // Values
        const actual = (tds[5]?.textContent || '').trim() || null;
        const forecast = (tds[6]?.textContent || '').trim() || null;
        const previous = (tds[7]?.textContent || '').trim() || null;

        if (eventName && timeText && countryCode) {
            rows.push({
                date: currentDate,
                time: timeText,
                countryCode: countryCode,
                bull: bullCount,
                name: eventName,
                url: eventUrl,
                actual: actual,
                forecast: forecast,
                previous: previous,
            });
        }
    }
    return rows;
}
