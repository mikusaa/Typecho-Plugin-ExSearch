console.log(' %c ExSearch %c https://blog.imalan.cn/archives/261/ ', 'color: #fadfa3; background: #23b7e5; padding:5px;', 'background: #1c2b36; padding:5px;');

(() => {
    if (window.__ExSearchInitialized) {
        return;
    }
    window.__ExSearchInitialized = true;

    const CONFIG = {
        TRANSLATION: {
            POSTS: '文章',
            PAGES: '页面',
            CATEGORIES: '分类',
            TAGS: '标签',
            UNTITLED: '（未命名）',
            LOADING: '正在加载搜索索引...',
            LOAD_FAILED: '搜索索引加载失败',
            RETRY: '点击重试',
            EMPTY: '未找到匹配结果'
        },
        ROOT_URL: window.ExSearchConfig?.root || '',
        CONTENT_URL: window.ExSearchConfig?.api || '',
        EMPTY_LIMIT: {
            POSTS: 10,
            PAGES: 10,
            CATEGORIES: 20,
            TAGS: 20
        },
        DEBOUNCE_MS: 120
    };

    let main = document.querySelector('.ins-search');
    if (!main) {
        main = document.createElement('div');
        main.className = 'ins-search';
        main.innerHTML = `
            <div class="ins-search-overlay"></div>
            <div class="ins-search-container">
                <div class="ins-search-container-wrapper">
                    <div class="ins-input-wrapper">
                        <input type="text" class="ins-search-input" placeholder="搜索点什么吧..." />
                        <span class="ins-close ins-selectable"><i class="iconfont icon-close"></i></span>
                    </div>
                    <div class="ins-section-wrapper">
                        <div class="ins-section-container"></div>
                    </div>
                </div>
            </div>
        `.trim();
        document.body.appendChild(main);
    }

    const input = main.querySelector('.ins-search-input');
    const wrapper = main.querySelector('.ins-section-wrapper');
    const container = main.querySelector('.ins-section-container');

    if (!input || !wrapper || !container) {
        return;
    }

    let searchData = {
        posts: [],
        pages: [],
        categories: [],
        tags: []
    };
    let loadState = 'idle';
    let isComposing = false;
    let searchTimer = null;

    const ModalHelper = {
        scrollTop: 0,
        beforeModal() {
            const scrollingElement = document.scrollingElement || document.documentElement;
            ModalHelper.scrollTop = scrollingElement ? scrollingElement.scrollTop : 0;
            document.body.classList.add('es-modal-open');
            document.body.style.top = `${-ModalHelper.scrollTop}px`;
        },
        closeModal() {
            const scrollingElement = document.scrollingElement || document.documentElement;
            document.body.classList.remove('es-modal-open');
            document.body.style.top = '';
            if (scrollingElement) {
                scrollingElement.scrollTop = ModalHelper.scrollTop;
            }
        }
    };

    function createCompatItem(element) {
        if (!element) {
            if (window.jQuery) {
                return window.jQuery();
            }
            return {
                length: 0,
                el: null,
                attr: () => undefined,
                get: () => undefined
            };
        }

        if (window.jQuery) {
            return window.jQuery(element);
        }

        return {
            0: element,
            length: 1,
            el: element,
            attr: (name) => element.getAttribute(name),
            get: (index) => (index === 0 ? element : undefined)
        };
    }

    function getClosest(target, selector) {
        const element = target?.nodeType === 1 ? target : target?.parentElement;
        return element?.closest?.(selector) ?? null;
    }

    function parseKeywords(keywords) {
        return String(keywords || '')
            .split(/\s+/)
            .filter(Boolean)
            .map((keyword) => keyword.toUpperCase());
    }

    function escapeRegExp(str) {
        return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    function extractToSet(json, key) {
        const values = new Map();
        const entries = [...(json.pages || []), ...(json.posts || [])];

        for (const entry of entries) {
            if (!Array.isArray(entry[key])) {
                continue;
            }
            for (const item of entry[key]) {
                values.set(item.name, item);
            }
        }

        return Array.from(values.values());
    }

    function normalizeSearchData(json) {
        const source = json && typeof json === 'object' ? json : {};
        return {
            posts: Array.isArray(source.posts) ? source.posts : [],
            pages: Array.isArray(source.pages) ? source.pages : [],
            categories: Array.isArray(source.categories) ? source.categories : extractToSet(source, 'categories'),
            tags: Array.isArray(source.tags) ? source.tags : extractToSet(source, 'tags')
        };
    }

    function renderStatus(message, showRetry) {
        const statusElem = document.createElement('div');

        container.innerHTML = '';
        statusElem.className = 'ins-search-status';
        statusElem.appendChild(document.createTextNode(message));

        if (showRetry) {
            const retryBtn = document.createElement('button');
            retryBtn.type = 'button';
            retryBtn.className = 'ins-search-retry';
            retryBtn.textContent = CONFIG.TRANSLATION.RETRY;
            statusElem.appendChild(retryBtn);
        }

        container.appendChild(statusElem);
    }

    function section(title) {
        const sectionElem = document.createElement('section');
        sectionElem.className = 'ins-section';

        const header = document.createElement('div');
        header.className = 'ins-section-header';
        header.textContent = title;

        sectionElem.appendChild(header);
        return sectionElem;
    }

    function searchItem(icon, title, slug, previewNode, url) {
        const item = document.createElement('div');
        item.className = 'ins-selectable ins-search-item';
        item.setAttribute('data-url', url || '');

        const header = document.createElement('div');
        header.className = 'header';

        const iconElem = document.createElement('i');
        iconElem.className = `iconfont icon-${icon}`;
        header.appendChild(iconElem);

        header.appendChild(document.createTextNode(title != null && title !== '' ? title : CONFIG.TRANSLATION.UNTITLED));

        if (slug) {
            const slugElem = document.createElement('span');
            slugElem.className = 'ins-slug';
            slugElem.textContent = slug;
            header.appendChild(slugElem);
        }

        item.appendChild(header);

        if (previewNode) {
            const previewElem = document.createElement('p');
            previewElem.className = 'ins-search-preview';
            previewElem.appendChild(previewNode);
            item.appendChild(previewElem);
        }

        return item;
    }

    function getFirstOccur(text, keywordArray) {
        const upperText = text.toUpperCase();
        let minIndex = -1;

        for (const keyword of keywordArray) {
            const idx = upperText.indexOf(keyword);
            if (idx > -1 && (minIndex === -1 || idx < minIndex)) {
                minIndex = idx;
            }
        }

        return minIndex;
    }

    function createPreviewFragment(text, keywordArray) {
        const rawText = String(text || '');
        if (!rawText) {
            return null;
        }

        const fragment = document.createDocumentFragment();
        const firstOccur = keywordArray.length ? getFirstOccur(rawText, keywordArray) : -1;
        const start = firstOccur > 20 ? firstOccur - 20 : 0;
        const end = start + 100;
        let snippet = rawText.slice(start, end);

        if (start > 0) {
            snippet = `...${snippet}`;
        }
        if (end < rawText.length) {
            snippet = `${snippet}...`;
        }

        if (!keywordArray.length) {
            fragment.appendChild(document.createTextNode(snippet));
            return fragment;
        }

        const sortedKeywords = [...keywordArray].sort((a, b) => b.length - a.length);
        const pattern = new RegExp(`(${sortedKeywords.map(escapeRegExp).join('|')})`, 'gi');
        const parts = snippet.split(pattern);

        for (let i = 0; i < parts.length; i++) {
            const part = parts[i];
            if (!part) {
                continue;
            }
            if (i % 2 === 1) {
                const mark = document.createElement('mark');
                mark.className = 'search-keyword';
                mark.textContent = part;
                fragment.appendChild(mark);
            } else {
                fragment.appendChild(document.createTextNode(part));
            }
        }

        return fragment;
    }

    function sectionFactory(keywordArray, type, array) {
        if (!array || array.length === 0) {
            return null;
        }

        const sectionTitle = CONFIG.TRANSLATION[type];
        let searchItems;

        switch (type) {
        case 'POSTS':
        case 'PAGES':
            searchItems = array.map((item) => {
                const previewNode = createPreviewFragment(item.text, keywordArray);
                return searchItem('file', item.title, null, previewNode, CONFIG.ROOT_URL + item.path);
            });
            break;

        case 'CATEGORIES':
        case 'TAGS':
            searchItems = array.map((item) => searchItem(
                type === 'CATEGORIES' ? 'folder' : 'tag',
                item.name,
                item.slug,
                null,
                item.permalink
            ));
            break;

        default:
            return null;
        }

        const sec = section(sectionTitle);
        for (const item of searchItems) {
            sec.appendChild(item);
        }

        return sec;
    }

    function matchesAllKeywords(keywordArray, obj, fields) {
        return keywordArray.every((keyword) => fields.some((field) => (
            Object.prototype.hasOwnProperty.call(obj, field) &&
            String(obj[field]).toUpperCase().includes(keyword)
        )));
    }

    function computeWeight(patterns, obj, fields, weights) {
        let value = 0;

        for (const pattern of patterns) {
            for (let j = 0; j < fields.length; j++) {
                const field = fields[j];
                if (Object.prototype.hasOwnProperty.call(obj, field)) {
                    const matches = String(obj[field]).match(pattern);
                    if (matches) {
                        value += matches.length * weights[j];
                    }
                }
            }
        }

        return value;
    }

    function filterAndSort(items, keywordArray, patterns, fields, weights) {
        const scored = [];

        for (const item of items) {
            if (matchesAllKeywords(keywordArray, item, fields)) {
                scored.push({
                    item,
                    score: computeWeight(patterns, item, fields, weights)
                });
            }
        }

        scored.sort((a, b) => b.score - a.score);
        return scored.map((entry) => entry.item);
    }

    function search(data, keywordArray) {
        if (!keywordArray.length) {
            return {
                posts: data.posts.slice(0, CONFIG.EMPTY_LIMIT.POSTS),
                pages: data.pages.slice(0, CONFIG.EMPTY_LIMIT.PAGES),
                categories: data.categories.slice(0, CONFIG.EMPTY_LIMIT.CATEGORIES),
                tags: data.tags.slice(0, CONFIG.EMPTY_LIMIT.TAGS)
            };
        }

        const patterns = keywordArray.map((keyword) => new RegExp(escapeRegExp(keyword), 'ig'));

        return {
            posts: filterAndSort(data.posts, keywordArray, patterns, ['title', 'text'], [3, 1]),
            pages: filterAndSort(data.pages, keywordArray, patterns, ['title', 'text'], [3, 1]),
            categories: filterAndSort(data.categories, keywordArray, patterns, ['name', 'slug'], [1, 1]),
            tags: filterAndSort(data.tags, keywordArray, patterns, ['name', 'slug'], [1, 1])
        };
    }

    function searchResultToDOM(keywordArray, searchResult) {
        const keys = ['posts', 'pages', 'categories', 'tags'];
        let hasResult = false;

        container.innerHTML = '';

        for (const key of keys) {
            const sectionElem = sectionFactory(keywordArray, key.toUpperCase(), searchResult[key]);
            if (sectionElem) {
                container.appendChild(sectionElem);
                hasResult = true;
            }
        }

        if (!hasResult && keywordArray.length) {
            renderStatus(CONFIG.TRANSLATION.EMPTY, false);
        }
    }

    function scrollTo(item) {
        if (!item) {
            return;
        }

        const wrapperHeight = wrapper.clientHeight;
        const itemTop = item.offsetTop - wrapper.scrollTop;
        const itemBottom = item.offsetTop + item.clientHeight;

        if (itemBottom > wrapperHeight + wrapper.scrollTop) {
            wrapper.scrollTop = itemBottom - wrapperHeight;
        }

        if (itemTop < 0) {
            wrapper.scrollTop = item.offsetTop;
        }
    }

    function selectItemByDiff(value) {
        const items = Array.from(container.querySelectorAll('.ins-selectable'));
        if (!items.length) {
            return;
        }

        const prevPosition = items.findIndex((item) => item.classList.contains('active'));
        const nextPosition = (items.length + prevPosition + value) % items.length;

        if (prevPosition > -1) {
            items[prevPosition].classList.remove('active');
        }
        items[nextPosition].classList.add('active');
        scrollTo(items[nextPosition]);
    }

    function gotoLink(item) {
        const url = item?.getAttribute('data-url');
        if (url) {
            window.location.href = url;
        }
    }

    function emitExSearchCall(item, eventType) {
        if (typeof window.ExSearchCall !== 'function') {
            return false;
        }

        const compatItem = createCompatItem(item);
        const ctx = {
            url: item?.getAttribute('data-url') || '',
            element: item || null,
            eventType: eventType || ''
        };

        window.ExSearchCall(compatItem, ctx);
        return true;
    }

    function performSearch() {
        if (loadState !== 'loaded') {
            return;
        }
        const keywordArray = parseKeywords(input.value);
        searchResultToDOM(keywordArray, search(searchData, keywordArray));
    }

    function scheduleSearch() {
        if (loadState !== 'loaded') {
            return;
        }
        if (searchTimer) {
            window.clearTimeout(searchTimer);
        }
        searchTimer = window.setTimeout(() => {
            searchTimer = null;
            performSearch();
        }, CONFIG.DEBOUNCE_MS);
    }

    async function loadJSON(force) {
        if (!CONFIG.CONTENT_URL) {
            loadState = 'error';
            renderStatus(CONFIG.TRANSLATION.LOAD_FAILED, false);
            return;
        }

        if (loadState === 'loading' || (loadState === 'loaded' && !force)) {
            return;
        }

        loadState = 'loading';
        renderStatus(CONFIG.TRANSLATION.LOADING, false);

        try {
            const resp = await fetch(CONFIG.CONTENT_URL, { credentials: 'same-origin' });
            if (!resp.ok) {
                throw new Error('ExSearch load failed');
            }
            const json = await resp.json();
            searchData = normalizeSearchData(json);
            loadState = 'loaded';
            performSearch();
        } catch {
            loadState = 'error';
            renderStatus(CONFIG.TRANSLATION.LOAD_FAILED, true);
        }
    }

    function openSearch() {
        const scrollingElement = document.scrollingElement || document.documentElement;
        if (!main.classList.contains('show')) {
            main.classList.add('show');
            ModalHelper.beforeModal();
            if (scrollingElement) {
                scrollingElement.scrollTop = 0;
            }
        }
        input.focus();

        if (loadState === 'idle' || loadState === 'error') {
            loadJSON(false);
        } else if (loadState === 'loaded' && !container.children.length) {
            performSearch();
        }
    }

    function closeSearch() {
        if (!main.classList.contains('show')) {
            return;
        }
        main.classList.remove('show');
        ModalHelper.closeModal();
    }

    input.addEventListener('compositionstart', () => {
        isComposing = true;
    });

    input.addEventListener('compositionend', () => {
        isComposing = false;
        scheduleSearch();
    });

    input.addEventListener('input', () => {
        if (!isComposing) {
            scheduleSearch();
        }
    });

    document.addEventListener('focusin', (event) => {
        const trigger = getClosest(event.target, '.search-form-input');
        if (trigger) {
            openSearch();
        }
    });

    document.addEventListener('click', (event) => {
        const trigger = getClosest(event.target, '.search-form-input');
        if (trigger) {
            event.preventDefault();
            openSearch();
            return;
        }

        const retryBtn = getClosest(event.target, '.ins-search-retry');
        if (retryBtn && main.contains(retryBtn)) {
            event.preventDefault();
            loadJSON(true);
            return;
        }

        const item = getClosest(event.target, '.ins-search-item');
        if (item && main.contains(item)) {
            if (!emitExSearchCall(item, 'click')) {
                gotoLink(item);
            }
            return;
        }

        const closeTarget = getClosest(event.target, '.ins-close, .ins-search-overlay');
        if (closeTarget && main.contains(closeTarget)) {
            closeSearch();
        }
    });

    document.addEventListener('keydown', (event) => {
        if (!main.classList.contains('show')) {
            return;
        }

        switch (event.key) {
        case 'Escape':
            closeSearch();
            break;
        case 'ArrowUp':
            event.preventDefault();
            selectItemByDiff(-1);
            break;
        case 'ArrowDown':
            event.preventDefault();
            selectItemByDiff(1);
            break;
        case 'Enter': {
            const activeItem = container.querySelector('.ins-selectable.active');
            if (activeItem && !emitExSearchCall(activeItem, 'enter')) {
                gotoLink(activeItem);
            }
            break;
        }
        default:
            break;
        }
    });

    if (window.location.hash.trim() === '#ins-search') {
        openSearch();
    }
})();
