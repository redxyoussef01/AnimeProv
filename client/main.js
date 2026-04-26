window.onerror = function(msg, url, line) {
    alert("Error: " + msg + "\nurl: " + url + "\nline: " + line);
};
console.log('App starting...');
const API_URL = 'http://localhost:3001';

// DOM Elements
const torrentListContainer = document.getElementById('torrent-list');
const subscriptionListContainer = document.getElementById('subscription-list');
const mainPlayer = document.getElementById('main-player');
const playerPlaceholder = document.querySelector('.player-placeholder');
const currentTitle = document.getElementById('current-title');
const currentDesc = document.getElementById('current-desc');

const addTorrentBtn = document.getElementById('add-torrent-btn');
const torrentModal = document.getElementById('torrent-modal');
const cancelModal = document.getElementById('cancel-modal');
const submitTorrent = document.getElementById('submit-torrent');
const magnetInput = document.getElementById('magnet-input');
const refreshBtn = document.getElementById('refresh-btn');
const checkNewBtn = document.getElementById('check-new-btn');
const animeGrid = document.getElementById('anime-grid');
const homeView = document.getElementById('home-view');
const detailView = document.getElementById('detail-view');
const detailEpisodeList = document.getElementById('detail-episode-list');
const detailSearchInput = document.getElementById('detail-search-input');
const detailSearchBtn = document.getElementById('detail-search-btn');
const detailSearchResults = document.getElementById('detail-search-results');
const backToHome = document.getElementById('back-to-home');
const coverUploadInput = document.getElementById('cover-upload');
const uploadCoverBtn = document.getElementById('upload-cover-btn');
const logo = document.querySelector('.logo');
const continueSection = document.getElementById('continue-watching-section');
const continueGrid = document.getElementById('continue-grid');
const subSelector = document.getElementById('sub-selector');
const subBtn = document.getElementById('sub-btn');
const subMenu = document.getElementById('sub-menu');
const searchInput = document.getElementById('search-input');
const searchBtn = document.getElementById('search-btn');
const searchModal = document.getElementById('search-modal');
const searchResultsList = document.getElementById('search-results');
const closeSearch = document.getElementById('close-search');

let currentVideoPath = null;
let lastSavedTime = 0;
let lastSearchQuery = "";
let currentSelectedAnime = null;
let videos = [];
let airingMap = {}; // Global airing info cache

async function fetchVideos() {
    console.log('Fetching videos from:', `${API_URL}/api/videos`);
    try {
        const response = await fetch(`${API_URL}/api/videos`);
        console.log('Response received status:', response.status);
        videos = await response.json();
        console.log('Parsed videos count:', videos.length);
        renderVideos();
    } catch (error) {
        console.error('Error fetching videos:', error);
        if (animeGrid) animeGrid.innerHTML = `<div class="error">Failed to load library: ${error.message}</div>`;
    }
}

async function fetchRecentProgress() {
    try {
        const response = await fetch(`${API_URL}/api/progress/recent`);
        const recent = await response.json();
        renderContinueWatching(recent);
    } catch (error) {
        console.error('Error fetching recent progress:', error);
    }
}

function renderContinueWatching(recent) {
    if (!recent || recent.length === 0) {
        continueSection.style.display = 'none';
        return;
    }

    continueSection.style.display = 'block';
    continueGrid.innerHTML = recent.map(item => {
        const animeName = item.animeName || 'Unknown';
        const fileName = item.fileName || item.path.split(/[\\/]/).pop();
        const minutes = Math.floor(item.time / 60);
        const seconds = item.time % 60;
        
        return `
            <div class="continue-card" onclick="window.resumeVideo('${item.path.replace(/'/g, "\\'")}', '${animeName.replace(/'/g, "\\'")}')">
                <img src="${API_URL}/stream/${encodeURIComponent(animeName)}/cover.jpg" 
                     onerror="this.src='https://placehold.co/100x140?text=${encodeURIComponent(animeName)}'" 
                     class="continue-img">
                <div class="continue-info">
                    <span class="continue-title">${animeName}</span>
                    <span class="continue-ep">${getEpDisplay(fileName)}</span>
                    <div class="continue-progress">
                        <span class="continue-time">Resume at ${minutes}:${seconds < 10 ? '0'+seconds : seconds}</span>
                    </div>
                </div>
            </div>
        `;
    }).join('');
}

window.resumeVideo = async (relativePath, animeName) => {
    console.log('Resuming:', relativePath, animeName);
    if (videos.length === 0) await fetchVideos();
    
    // 1. Try to find by anime name first
    let group = videos.find(v => v.title === animeName);
    
    // 2. Fallback: Search all groups for the path if animeName didn't match perfectly
    if (!group) {
        console.log('Group not found by name, searching by path...');
        group = videos.find(g => g.episodes.some(ep => ep.path === relativePath));
    }

    if (!group) {
        console.error('Could not find anime group for resume');
        return;
    }

    const video = group.episodes.find(ep => ep.path === relativePath);
    if (!video) {
        console.error('Could not find video in group for resume');
        return;
    }

    await openAnimeDetail(videos.indexOf(group));
    playVideo(video.url, video.name);
};

function renderVideos() {
    if (!animeGrid) return;
    if (videos.length === 0) {
        animeGrid.innerHTML = '<div class="empty">No videos found in your library.</div>';
        return;
    }

    animeGrid.innerHTML = videos.map((group, index) => {
        return `
            <div class="anime-card" onclick="window.openAnimeDetail(${index})">
                <img src="${API_URL}/stream/${encodeURIComponent(group.title)}/cover.jpg" 
                     onerror="this.src='https://placehold.co/400x600?text=${encodeURIComponent(group.title)}'" 
                     class="card-img" alt="${group.title}">
                <div class="card-overlay">
                    <span class="card-meta">${group.episodes.length} Episodes</span>
                    <h3 class="card-title">${group.title}</h3>
                </div>
            </div>
        `;
    }).join('');
}

function getEpDisplay(name) {
    // Try to find a number after " - ", "E", "Episode ", or similar
    const match = name.match(/(?:\s-\s|E|Episode\s|S\d+E)(\d+)/i);
    if (match) return `Episode ${match[1]}`;
    // Fallback: try to find any 2-3 digit number that isn't 1080/720/etc.
    const matchAny = name.match(/(?<!\d)(?!1080|720|480|2160)(\d{1,3})(?!\d)/);
    return matchAny ? `Episode ${matchAny[1]}` : name;
}

window.openAnimeDetail = async (index) => {
    console.log('Opening detail for index:', index);
    const group = videos[index];
    if (!group) {
        console.error('Group not found for index:', index);
        return;
    }
    currentSelectedAnime = group;
    
    homeView.style.display = 'none';
    detailView.style.display = 'flex';
    
    currentTitle.innerText = group.title;
    currentDesc.innerText = `Library: ${group.title}`;
    
    // Render Episodes
    detailEpisodeList.innerHTML = group.episodes.map(video => `
        <div class="video-item" onclick="playVideo('${video.url}', '${video.name}')">
            <div class="video-details">
                <h4>${getEpDisplay(video.name)}</h4>
                <span class="dim">${(video.size / (1024 * 1024)).toFixed(1)} MB</span>
            </div>
        </div>
    `).join('');

    // Pre-fill search
    detailSearchInput.value = group.title;

    // AUTO-PLAY Logic:
    // 1. Try to find the last watched episode in this group
    try {
        const response = await fetch(`${API_URL}/api/progress/recent`);
        const recent = await response.json();
        const lastWatchedInGroup = recent.find(r => r.path.startsWith(group.title));
        
        if (lastWatchedInGroup) {
            const video = group.episodes.find(ep => ep.path === lastWatchedInGroup.path);
            if (video) {
                playVideo(video.url, video.name);
                return;
            }
        }
    } catch (e) { console.error('Auto-play progress check failed', e); }

    // 2. Fallback: play the first episode if nothing started
    if (group.episodes.length > 0) {
        playVideo(group.episodes[0].url, group.episodes[0].name);
    }
};

if (backToHome) {
    backToHome.onclick = () => {
        detailView.style.display = 'none';
        homeView.style.display = 'flex';
        if (mainPlayer) mainPlayer.pause();
        fetchVideos();
    };
}

logo.onclick = () => {
    detailView.style.display = 'none';
    homeView.style.display = 'flex';
    if (mainPlayer) mainPlayer.pause();
    fetchVideos();
};

if (uploadCoverBtn) uploadCoverBtn.onclick = () => coverUploadInput.click();

if (coverUploadInput) coverUploadInput.onchange = async (e) => {
    const file = e.target.files[0];
    if (!file || !currentSelectedAnime) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
        const base64Image = event.target.result;
        try {
            const response = await fetch(`${API_URL}/api/anime/upload-cover`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ 
                    anime: currentSelectedAnime.title, 
                    image: base64Image 
                })
            });
            const result = await response.json();
            alert(result.message);
        } catch (error) {
            alert('Failed to upload cover');
        }
    };
    reader.readAsDataURL(file);
};

window.downloadAllEpisodes = (event, title) => {
    event.stopPropagation();
    const groupIndex = videos.findIndex(v => v.title === title);
    if (groupIndex !== -1) {
        openAnimeDetail(groupIndex);
        performSearch();
    }
};

window.playVideo = (url, name) => {
    let videoData = null;
    videos.forEach(group => {
        const found = group.episodes.find(ep => ep.name === name);
        if (found) videoData = found;
    });

    if (!videoData) return;
    mainPlayer.src = url;
    
    const clearTracks = () => mainPlayer.querySelectorAll('track').forEach(t => t.remove());
    clearTracks();
    subSelector.style.display = 'none';

    fetch(`${API_URL}/api/video/metadata?path=${encodeURIComponent(videoData.path)}`)
        .then(res => res.json())
        .then(data => {
            const allSubs = [
                ...(videoData.subtitles || []).map(s => ({ ...s, type: 'external' })),
                ...(data.embeddedSubs || [])
            ];

            if (allSubs.length > 0) {
                // Find English subtitle index
                let englishIndex = allSubs.findIndex(s => 
                    (s.lang && s.lang.toLowerCase().startsWith('en')) || 
                    (s.name && (
                        s.name.toLowerCase().includes('english') || 
                        s.name.toLowerCase().includes('.en.') ||
                        s.name.toLowerCase().includes('(en)')
                    ))
                );
                
                // ONLY auto-enable if English is found
                const defaultIndex = englishIndex; 

                subSelector.style.display = 'block';
                allSubs.forEach((sub, i) => {
                    const track = document.createElement('track');
                    track.kind = 'subtitles';
                    track.label = sub.name;
                    track.srclang = sub.lang;
                    track.src = sub.url;
                    if (i === defaultIndex) track.default = true;
                    mainPlayer.appendChild(track);
                });

                if (defaultIndex !== -1) {
                    setTimeout(() => {
                        // Explicitly disable ALL tracks first to prevent dual-subtitles
                        for (let i = 0; i < mainPlayer.textTracks.length; i++) {
                            mainPlayer.textTracks[i].mode = 'disabled';
                        }
                        // Enable ONLY the chosen one
                        if (mainPlayer.textTracks[defaultIndex]) {
                            mainPlayer.textTracks[defaultIndex].mode = 'showing';
                        }
                    }, 200);
                }

                subMenu.innerHTML = `
                    <div class="sub-option ${defaultIndex === -1 ? 'active' : ''}" onclick="setSubtitle(-1)">Off</div>
                    ${allSubs.map((sub, i) => `
                        <div class="sub-option ${i === defaultIndex ? 'active' : ''}" onclick="setSubtitle(${i})">
                            ${sub.name} ${sub.type === 'embedded' ? '(Embed)' : ''}
                        </div>
                    `).join('')}
                `;
            }
        })
        .catch(err => console.error('Sub fetch error:', err));

    mainPlayer.play();
    playerPlaceholder.style.display = 'none';
    currentTitle.innerText = name;
    currentDesc.innerText = 'Now playing from local storage';
    currentVideoPath = videoData.path;

    fetch(`${API_URL}/api/progress/get?path=${encodeURIComponent(currentVideoPath)}`)
        .then(res => res.json())
        .then(data => {
            if (data.time > 5) mainPlayer.currentTime = data.time;
        });
    
    document.querySelectorAll('.video-item').forEach(item => {
        item.classList.remove('active');
        if (item.querySelector('h4').innerText === name) item.classList.add('active');
    });
};

window.setSubtitle = (index) => {
    const tracks = mainPlayer.textTracks;
    for (let i = 0; i < tracks.length; i++) {
        tracks[i].mode = (i === index) ? 'showing' : 'disabled';
    }
    
    // Update UI active state
    document.querySelectorAll('.sub-option').forEach((opt, i) => {
        opt.classList.remove('active');
        // i-1 because the first option is "Off" (index -1)
        if (i - 1 === index) opt.classList.add('active');
    });

    subMenu.classList.remove('active');
};

if (subBtn) subBtn.onclick = (e) => {
    e.stopPropagation();
    subMenu.classList.toggle('active');
};

window.onclick = (event) => {
    if (event.target === searchModal) searchModal.classList.remove('active');
    if (event.target === torrentModal) torrentModal.classList.remove('active');
    if (subMenu) subMenu.classList.remove('active');
};

if (mainPlayer) mainPlayer.ontimeupdate = () => {
    const now = Math.floor(mainPlayer.currentTime);
    if (currentVideoPath && now % 5 === 0 && now !== lastSavedTime) {
        lastSavedTime = now;
        fetch(`${API_URL}/api/progress/save`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: currentVideoPath, time: now })
        });
    }
};

async function fetchTorrents() {
    try {
        const response = await fetch(`${API_URL}/api/torrent/status`);
        const torrents = await response.json();
        renderTorrents(torrents);
    } catch (error) { console.error('Error fetching torrents:', error); }
}

function renderTorrents(torrents) {
    if (!torrentListContainer) return;
    if (torrents.length === 0) {
        torrentListContainer.innerHTML = '<p class="dim">No active downloads</p>';
        return;
    }

    torrentListContainer.innerHTML = torrents.map(t => `
        <div class="torrent-item">
            <div class="torrent-header">
                <div class="torrent-info">
                    <span class="torrent-name">${t.name || 'Fetching metadata...'}</span>
                    <span>${(t.progress * 100).toFixed(1)}%</span>
                </div>
                <div class="torrent-actions">
                    <button class="pause-btn btn-icon" onclick="togglePause('${t.infoHash}', ${t.paused})" title="${t.paused ? 'Resume' : 'Pause'}">
                        ${t.paused 
                            ? `<svg viewBox="0 0 24 24" width="14" height="14"><path fill="currentColor" d="M8 5v14l11-7z"/></svg>`
                            : `<svg viewBox="0 0 24 24" width="14" height="14"><path fill="currentColor" d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>`
                        }
                    </button>
                    <button class="remove-btn" onclick="removeTorrent('${t.infoHash}')" title="Stop and Remove">
                        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M18 6L6 18M6 6l12 12"></path>
                        </svg>
                    </button>
                </div>
            </div>
            <div class="progress-bar">
                <div class="progress-fill" style="width: ${t.progress * 100}%"></div>
            </div>
        </div>
    `).join('');
}

window.togglePause = async (infoHash, isPaused) => {
    const endpoint = isPaused ? 'resume' : 'pause';
    try {
        await fetch(`${API_URL}/api/torrent/${endpoint}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ infoHash })
        });
        fetchTorrents();
    } catch (error) { console.error('Pause/Resume error:', error); }
};

window.removeTorrent = async (infoHash) => {
    if (!confirm('Are you sure?')) return;
    try {
        await fetch(`${API_URL}/api/torrent/remove`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ infoHash })
        });
        fetchTorrents();
    } catch (error) { alert('Failed to remove'); }
};

if (addTorrentBtn) addTorrentBtn.onclick = () => torrentModal.classList.add('active');
if (cancelModal) cancelModal.onclick = () => torrentModal.classList.remove('active');

if (submitTorrent) submitTorrent.onclick = async () => {
    const magnetURI = magnetInput.value.trim();
    if (!magnetURI) return;
    try {
        await fetch(`${API_URL}/api/torrent/add`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ magnetURI })
        });
        torrentModal.classList.remove('active');
        magnetInput.value = '';
    } catch (error) { alert('Failed to add'); }
};

if (refreshBtn) refreshBtn.onclick = fetchVideos;
if (checkNewBtn) checkNewBtn.onclick = async () => {
    checkNewBtn.classList.add('spinning');
    try { await fetch(`${API_URL}/api/torrent/check-now`); alert('Sync started!'); } 
    catch (e) { alert('Sync failed'); }
    setTimeout(() => checkNewBtn.classList.remove('spinning'), 2000);
};

// Global Search (Header)
if (searchBtn) searchBtn.onclick = () => performGlobalSearch();
if (searchInput) searchInput.onkeypress = (e) => { if (e.key === 'Enter') performGlobalSearch(); };
if (closeSearch) closeSearch.onclick = () => searchModal.classList.remove('active');

async function performGlobalSearch() {
    const query = searchInput.value.trim();
    if (!query) return;
    
    searchModal.classList.add('active');
    searchResultsList.innerHTML = '<div class="loader">Searching Nyaa...</div>';
    
    try {
        const response = await fetch(`${API_URL}/api/torrent/search?q=${encodeURIComponent(query)}`);
        const results = await response.json();
        renderSearchResults(results, searchResultsList);
    } catch (error) { 
        searchResultsList.innerHTML = '<div class="error">Search failed.</div>'; 
    }
}

if (detailSearchBtn) detailSearchBtn.onclick = performSearch;
if (detailSearchInput) detailSearchInput.onkeypress = (e) => { if (e.key === 'Enter') performSearch(); };

async function performSearch() {
    const query = detailSearchInput.value.trim();
    if (!query) return;
    detailSearchResults.innerHTML = '<div class="loader">Searching...</div>';
    try {
        const response = await fetch(`${API_URL}/api/torrent/search?q=${encodeURIComponent(query)}`);
        const results = await response.json();
        renderSearchResults(results, detailSearchResults);
    } catch (error) { detailSearchResults.innerHTML = '<div class="error">Search failed.</div>'; }
}

function renderSearchResults(results, container) {
    if (!container) return;
    if (results.length === 0) {
        container.innerHTML = '<p class="dim">No results found.</p>';
        return;
    }
    const existingFileNames = videos.flatMap(v => v.episodes.map(ep => ep.name.toLowerCase()));
    container.innerHTML = results.map(t => {
        const isDownloaded = existingFileNames.some(name => t.title.toLowerCase().includes(name) || name.includes(t.title.toLowerCase()));
        return `
        <div class="search-item glass ${isDownloaded ? 'downloaded' : ''}">
            <div class="search-info">
                <h4>${t.title}</h4>
                <div class="search-meta">
                    <span class="seeds">${t.seeds} Seeds</span> • <span>${t.size}</span>
                </div>
            </div>
            <button class="btn-primary btn-sm" onclick="downloadTorrent('${t.magnet.replace(/'/g, "\\'")}')" ${isDownloaded ? 'disabled' : ''}>
                ${isDownloaded ? '✓' : 'Download'}
            </button>
        </div>
    `;}).join('');
}

window.downloadTorrent = async (magnetURI) => {
    try {
        await fetch(`${API_URL}/api/torrent/add`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ magnetURI })
        });
        alert('Download started!');
    } catch (error) { alert('Failed'); }
};

async function fetchSubscriptions() {
    try {
        const response = await fetch(`${API_URL}/api/subscriptions`);
        const subs = await response.json();
        renderSubscriptions(subs);
    } catch (error) { console.error(error); }
}

function renderSubscriptions(subs) {
    if (!subscriptionListContainer) return;
    if (subs.length === 0) {
        subscriptionListContainer.innerHTML = '<p class="dim">None</p>';
        return;
    }
    subscriptionListContainer.innerHTML = subs.map(s => `
        <div class="sub-item">
            <span>${s.anime}</span>
            <button class="remove-btn" onclick="deleteSubscription('${s.anime.replace(/'/g, "\\'")}')">×</button>
        </div>
    `).join('');
}

window.deleteSubscription = async (anime) => {
    if (!confirm(`Delete ${anime}?`)) return;
    try {
        await fetch(`${API_URL}/api/subscriptions/delete`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ anime })
        });
        fetchSubscriptions();
    } catch (error) { alert('Failed'); }
};

async function fetchAiringSchedule() {
    try {
        const scheduleContainer = document.getElementById('airing-schedule');
        if (!scheduleContainer) return;

        const todayResponse = await fetch('https://api.jikan.moe/v4/schedules?filter=today');
        const todayData = await todayResponse.json();
        
        if (todayData.data) {
            const subResponse = await fetch(`${API_URL}/api/subscriptions`);
            const subs = await subResponse.json();
            const subNames = subs.map(s => s.anime.toLowerCase());

            const todayStr = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

            scheduleContainer.innerHTML = todayData.data.map(anime => {
                const isSubscribed = subNames.some(name => anime.title.toLowerCase().includes(name) || name.includes(anime.title.toLowerCase()));
                const airTime = anime.broadcast.time || 'TBD';
                
                return `
                    <div class="schedule-item ${isSubscribed ? 'highlight' : ''}">
                        <img src="${anime.images.jpg.small_image_url}" class="schedule-img">
                        <div class="schedule-info">
                            <span class="schedule-title">${anime.title}</span>
                            <div class="schedule-meta">
                                <span class="air-time">📅 ${todayStr} • 🕒 ${airTime}</span>
                                ${isSubscribed ? '<span class="status-tag sm">Following</span>' : ''}
                            </div>
                        </div>
                    </div>
                `;
            }).join('');
        }
    } catch (error) { console.error('Airing fetch failed:', error); }
}

// Start everything
fetchVideos();
fetchRecentProgress();
fetchSubscriptions();
fetchAiringSchedule();

setInterval(fetchTorrents, 2000);
setInterval(fetchVideos, 15000);
setInterval(fetchRecentProgress, 10000);
setInterval(fetchSubscriptions, 30000);
setInterval(fetchAiringSchedule, 3600000); // Update schedule every hour
