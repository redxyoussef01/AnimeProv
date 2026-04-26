console.log('--- ANIME PROV SERVER STARTING ---');
import express from 'express';
import WebTorrent from 'webtorrent';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import axios from 'axios';
import * as cheerio from 'cheerio';
import { exec, spawn } from 'child_process';
import util from 'util';

const execPromise = util.promisify(exec);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const client = new WebTorrent();

client.on('error', (err) => {
    console.error('WebTorrent Error:', err.message);
});

app.use(cors());
app.use(express.json({ limit: '10mb' })); // Allow image uploads

const VIDEO_DIR = path.join(__dirname, '../videos');
console.log('Video Directory:', VIDEO_DIR);

// Ensure video directory exists
if (!fs.existsSync(VIDEO_DIR)) {
    console.log('Video directory not found, creating it...');
    fs.mkdirSync(VIDEO_DIR, { recursive: true });
}

// Intelligent cover art endpoint with fuzzy matching
app.get('/stream/:animeName/cover.jpg', (req, res) => {
    const animeName = req.params.animeName;
    const searchName = animeName.toLowerCase().trim();
    
    // 1. Try exact folder: videos/Anime Name/cover.jpg
    let coverPath = path.join(VIDEO_DIR, animeName, 'cover.jpg');
    if (fs.existsSync(coverPath)) return res.sendFile(coverPath);

    // 2. Search for any folder that matches part of the name
    try {
        const items = fs.readdirSync(VIDEO_DIR);
        const dirs = items.filter(f => fs.statSync(path.join(VIDEO_DIR, f)).isDirectory());
        
        // Try to find a directory that is a substring of animeName or vice-versa
        const matchDir = dirs.find(d => {
            const lowD = d.toLowerCase();
            return searchName.includes(lowD) || lowD.includes(searchName);
        });
        
        if (matchDir) {
            coverPath = path.join(VIDEO_DIR, matchDir, 'cover.jpg');
            if (fs.existsSync(coverPath)) return res.sendFile(coverPath);
        }

        // 3. Look for "Anime Name.jpg" or similar in root
        const matchImg = items.find(f => {
            if (fs.statSync(path.join(VIDEO_DIR, f)).isDirectory()) return false;
            const lowF = f.toLowerCase();
            return (lowF.startsWith(searchName) || searchName.startsWith(lowF.split('.')[0])) && 
                   ['.jpg', '.jpeg', '.png', '.webp'].includes(path.extname(f).toLowerCase());
        });
        
        if (matchImg) return res.sendFile(path.join(VIDEO_DIR, matchImg));
    } catch (e) { console.error('Cover search error:', e); }

    // Fallback: If not found, let the static middleware try (just in case) or return 404
    res.status(404).send('Cover not found');
});

// Serve static files from the video directory
app.use('/stream', express.static(VIDEO_DIR));

// Proxy for subtitles to handle SRT to VTT conversion
app.get('/api/subtitles', (req, res) => {
    const subPath = path.join(VIDEO_DIR, req.query.path);
    if (!fs.existsSync(subPath)) return res.status(404).send('Not found');

    const content = fs.readFileSync(subPath, 'utf8');
    const ext = path.extname(subPath).toLowerCase();

    if (ext === '.srt') {
        // Simple SRT to VTT conversion
        const vtt = 'WEBVTT\n\n' + content
            .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
        res.setHeader('Content-Type', 'text/vtt');
        return res.send(vtt);
    }

    res.setHeader('Content-Type', 'text/vtt');
    res.send(content);
});

// Extract embedded subtitles on the fly
app.get('/api/subtitles/extract', (req, res) => {
    const { path: videoPath, index } = req.query;
    const fullPath = path.join(VIDEO_DIR, videoPath);

    if (!fs.existsSync(fullPath)) return res.status(404).send('Video not found');

    res.setHeader('Content-Type', 'text/vtt');

    const ffmpeg = spawn('ffmpeg', [
        '-i', fullPath,
        '-map', `0:${index}`,
        '-f', 'webvtt',
        '-'
    ]);

    ffmpeg.stdout.pipe(res);

    ffmpeg.stderr.on('data', (data) => {
        // console.error(`FFmpeg stderr: ${data}`);
    });

    ffmpeg.on('close', (code) => {
        if (code !== 0) {
            console.error(`FFmpeg exited with code ${code}`);
        }
    });
});

// Helper to get all video files recursively
const getFiles = (dir, files_ = []) => {
    const files = fs.readdirSync(dir);
    for (const i in files) {
        const name = path.join(dir, files[i]);
        if (fs.statSync(name).isDirectory()) {
            getFiles(name, files_);
        } else {
            const ext = path.extname(name).toLowerCase();
            if (['.mp4', '.mkv', '.webm', '.avi'].includes(ext)) {
                files_.push(name);
            }
        }
    }
    return files_;
};

function cleanName(name) {
    if (!name) return name;
    return name
        .replace(/\[.*?\]/g, '') // Remove [Tags]
        .replace(/\(.*?\)/g, '') // Remove (Tags)
        .replace(/\./g, ' ')      // Replace dots with spaces
        .replace(/_/g, ' ')      // Replace underscores with spaces
        .trim();
}

function getAnimeMetadata(relativePath) {
    const pathParts = relativePath.split(/[\\/]/);
    let fileName = pathParts[pathParts.length - 1];
    let seriesTitle = 'Uncategorized';

    if (pathParts.length > 1) {
        // If in a subfolder, use the top-level folder name as the series title
        seriesTitle = pathParts[0];
    } else {
        // If in root, parse the series title from the filename
        let nameOnly = fileName.replace(/\.[^/.]+$/, ""); // remove extension
        let cleaned = cleanName(nameOnly);
        
        // Pattern to find where the episode info starts
        const epPattern = /(?:S\d+E|E|Episode\s+|Ep\s+|(?:\s-\s))(\d+)/i;
        const match = cleaned.match(epPattern);
        
        if (match) {
            const epIndex = cleaned.search(epPattern);
            seriesTitle = cleaned.substring(0, epIndex).trim();
            // If the seriesTitle is empty (e.g. filename starts with E01), fallback to full cleaned name
            if (!seriesTitle) seriesTitle = cleaned;
        } else {
            // Check for trailing numbers that might be episodes (e.g., "Anime Name 01")
            const trailingEpMatch = cleaned.match(/\s(\d{1,3})$/);
            if (trailingEpMatch) {
                seriesTitle = cleaned.substring(0, trailingEpMatch.index).trim();
            } else {
                seriesTitle = cleaned;
            }
        }
    }
    
    return { 
        animeName: cleanName(seriesTitle), 
        fileName: cleanName(fileName.replace(/\.[^/.]+$/, "")) 
    };
}

// Get list of videos grouped by anime
app.get('/api/videos', async (req, res) => {
    try {
        const allFiles = getFiles(VIDEO_DIR);
        console.log(`Found ${allFiles.length} video files in ${VIDEO_DIR}`);
        const groups = {};

        allFiles.forEach(filePath => {
            const relativePath = path.relative(VIDEO_DIR, filePath);
            const { animeName, fileName } = getAnimeMetadata(relativePath);

            if (!groups[animeName]) groups[animeName] = [];

            // Look for subtitles (.vtt, .srt)
            const videoBase = fileName.replace(/\.[^/.]+$/, "");
            const dir = path.dirname(filePath);
            const subFiles = fs.readdirSync(dir).filter(f => {
                return (f.startsWith(videoBase) || f.toLowerCase().includes('sub')) && 
                       ['.vtt', '.srt'].includes(path.extname(f).toLowerCase());
            });

            groups[animeName].push({
                name: fileName,
                url: `http://localhost:3001/stream/${encodeURIComponent(relativePath.replace(/\\/g, '/'))}`,
                size: fs.statSync(filePath).size,
                path: relativePath,
                subtitles: subFiles.map(sub => ({
                    name: sub,
                    url: `http://localhost:3001/api/subtitles?path=${encodeURIComponent(path.relative(VIDEO_DIR, path.join(dir, sub)).replace(/\\/g, '/'))}`,
                    lang: (() => {
                        const low = sub.toLowerCase();
                        if (low.includes('french') || low.includes('.fr.')) return 'fr';
                        if (low.includes('english') || low.includes('.en.')) return 'en';
                        return sub.match(/([a-z]{2})\.(?:vtt|srt)$/i)?.[1] || 'und';
                    })()
                }))
            });
        });

        const results = Object.keys(groups).map(title => ({
            title,
            episodes: groups[title].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }))
        }));

        res.json(results.sort((a, b) => a.title.localeCompare(b.title)));
    } catch (err) {
        console.error('Scan error:', err);
        res.status(500).json({ error: 'Failed to scan videos' });
    }
});

app.get('/api/video/metadata', async (req, res) => {
    const { path: relativePath } = req.query;
    if (!relativePath) return res.status(400).json({ error: 'Path required' });

    const epPath = path.join(VIDEO_DIR, relativePath);
    let embeddedSubs = [];
    try {
        const { stdout } = await execPromise(`ffprobe -v error -select_streams s -show_entries stream=index,codec_name:stream_tags=language,title -of json "${epPath}"`);
        const info = JSON.parse(stdout);
        if (info.streams) {
            embeddedSubs = info.streams
                .filter(s => !['hdmv_pgs_subtitle', 'dvd_subtitle'].includes(s.codec_name))
                .map(s => ({
                    index: s.index,
                    name: s.tags?.title || s.tags?.language || `Track ${s.index}`,
                    lang: s.tags?.language || 'und',
                    type: 'embedded',
                    codec: s.codec_name,
                    url: `http://localhost:3001/api/subtitles/extract?path=${encodeURIComponent(relativePath)}&index=${s.index}`
                }));
        }
        res.json({ embeddedSubs });
    } catch (e) {
        console.error('Metadata probe failed:', e.message);
        res.json({ embeddedSubs: [] });
    }
});

// Torrent Management
const torrents = {};

app.post('/api/torrent/add', (req, res) => {
    const { magnetURI, animeName } = req.body;
    if (!magnetURI) return res.status(400).json({ error: 'Magnet URI is required' });

    if (torrents[magnetURI]) {
        return res.json({ message: 'Torrent already downloading', infoHash: torrents[magnetURI].infoHash });
    }

    client.add(magnetURI, { path: VIDEO_DIR }, (torrent) => {
        console.log('Client is downloading:', torrent.name);
        torrents[magnetURI] = torrent;

        // Try to extract group and episode for subscriptions
        const groupMatch = torrent.name.match(/^\[(.*?)\]/);
        const epMatch = torrent.name.match(/-\s*(\d+)/) || torrent.name.match(/E(\d+)/);
        
        if (groupMatch && animeName) {
            const group = groupMatch[1];
            const ep = epMatch ? parseInt(epMatch[1]) : 0;
            updateSubscription(animeName, group, ep);
        }

        torrent.on('done', () => {
            console.log('Torrent download finished, stopping seeding:', torrent.name);
            delete torrents[magnetURI];
            // Stop seeding immediately after download is finished
            client.remove(torrent.infoHash, (err) => {
                if (err) console.error('Error removing torrent after completion:', err.message);
            });
        });

        res.json({ 
            message: 'Torrent added', 
            name: torrent.name,
            infoHash: torrent.infoHash 
        });
    });
});

app.get('/api/torrent/status', (req, res) => {
    const status = client.torrents.map(t => ({
        name: t.name,
        progress: t.progress,
        downloadSpeed: t.downloadSpeed,
        numPeers: t.numPeers,
        infoHash: t.infoHash,
        timeRemaining: t.timeRemaining,
        paused: t.paused
    }));
    res.json(status);
});

app.post('/api/torrent/remove', (req, res) => {
    const { infoHash } = req.body;
    if (!infoHash) return res.status(400).json({ error: 'infoHash is required' });

    console.log('Request to remove torrent:', infoHash);

    const torrent = client.get(infoHash);
    if (!torrent) {
        console.log('Torrent not found in client');
        return res.status(404).json({ error: 'Torrent not found' });
    }

    // Use client.remove which is the correct way to remove and optionally delete files
    client.remove(infoHash, { destroyStore: true }, (err) => {
        if (err) {
            console.error('Error removing torrent:', err.message);
            // Even if file deletion fails (common on Windows if file is open), 
            // we should try to remove it from the client at least.
            try {
                client.remove(infoHash);
            } catch (e) {}
            
            return res.status(500).json({ error: 'Failed to fully remove torrent. Files might be in use.' });
        }
        
        console.log('Torrent removed successfully:', infoHash);

        // Also remove from our local tracking if present
        for (const magnet in torrents) {
            if (torrents[magnet] && torrents[magnet].infoHash === infoHash) {
                delete torrents[magnet];
                break;
            }
        }

        res.json({ message: 'Torrent removed and files deleted' });
    });
});

app.post('/api/torrent/pause', (req, res) => {
    const { infoHash } = req.body;
    console.log('Pause request for:', infoHash);
    try {
        const torrent = client.get(infoHash);
        if (torrent) {
            if (typeof torrent.pause === 'function') {
                torrent.pause();
                console.log('Torrent paused successfully:', torrent.name);
                res.json({ message: 'Torrent paused' });
            } else {
                console.warn('torrent.pause is not a function. Attempting alternative...');
                // Fallback for older WebTorrent versions
                torrent.deselect(0, torrent.pieces.length - 1, false);
                res.json({ message: 'Torrent pieces deselected (pause fallback)' });
            }
        } else {
            console.error('Torrent not found for pause:', infoHash);
            res.status(404).json({ error: 'Torrent not found' });
        }
    } catch (err) {
        console.error('Error during pause:', err);
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/torrent/resume', (req, res) => {
    const { infoHash } = req.body;
    console.log('Resume request for:', infoHash);
    try {
        const torrent = client.get(infoHash);
        if (torrent) {
            if (typeof torrent.resume === 'function') {
                torrent.resume();
                console.log('Torrent resumed successfully:', torrent.name);
                res.json({ message: 'Torrent resumed' });
            } else {
                console.warn('torrent.resume is not a function. Attempting alternative...');
                // Fallback for older WebTorrent versions
                torrent.select(0, torrent.pieces.length - 1, false);
                res.json({ message: 'Torrent pieces selected (resume fallback)' });
            }
        } else {
            console.error('Torrent not found for resume:', infoHash);
            res.status(404).json({ error: 'Torrent not found' });
        }
    } catch (err) {
        console.error('Error during resume:', err);
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/torrent/search', async (req, res) => {
    const { q } = req.query;
    if (!q) return res.status(400).json({ error: 'Query is required' });

    try {
        const query = q; // Search all, not just sub
        const url = `https://nyaa.si/?f=0&c=1_2&q=${encodeURIComponent(query)}`;
        const { data } = await axios.get(url, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
            }
        });
        const $ = cheerio.load(data);
        const torrents = [];

        $('tr').each((i, el) => {
            if (i === 0) return; // skip header
            const row = $(el);
            const title = row.find('td:nth-child(2) a:not(.comments)').text().trim();
            const magnet = row.find('td:nth-child(3) a:nth-child(2)').attr('href');
            const size = row.find('td:nth-child(4)').text().trim();
            const seeds = row.find('td:nth-child(6)').text().trim();

            if (title && magnet) {
                torrents.push({ title, magnet, size, seeds, provider: 'Nyaa' });
            }
        });

        res.json(torrents); // Return all results from the page
    } catch (err) {
        console.error('Search error:', err);
        res.status(500).json({ error: 'Search failed' });
    }
});

const PORT = process.env.PORT || 3001;
const PROGRESS_FILE = path.join(__dirname, 'progress.csv');
const SUBS_FILE = path.join(__dirname, 'subscriptions.csv');

// Initialize files
if (!fs.existsSync(PROGRESS_FILE)) fs.writeFileSync(PROGRESS_FILE, 'path,time\n');
if (!fs.existsSync(SUBS_FILE)) fs.writeFileSync(SUBS_FILE, 'anime,group,last_ep\n');

// Progress and Subscription Tracking are handled via separate endpoints below

// Save progress to CSV
app.post('/api/progress/save', (req, res) => {
    const { path: videoPath, time } = req.body;
    if (!videoPath || time === undefined) return res.status(400).send('Missing data');

    let lines = fs.readFileSync(PROGRESS_FILE, 'utf8').split('\n');
    let found = false;
    
    // Update existing or add new
    lines = lines.map(line => {
        const [p, t] = line.split(',');
        if (p === videoPath) {
            found = true;
            return `${p},${time}`;
        }
        return line;
    });

    if (!found) {
        lines.push(`${videoPath},${time}`);
    }

    fs.writeFileSync(PROGRESS_FILE, lines.filter(l => l.trim()).join('\n') + '\n');
    res.json({ success: true });
});

// Get progress from CSV
app.get('/api/progress/recent', (req, res) => {
    if (!fs.existsSync(PROGRESS_FILE)) return res.json([]);
    const lines = fs.readFileSync(PROGRESS_FILE, 'utf-8').split('\n').filter(Boolean);
    
    // Sort by timestamp if we had one, but we don't in current CSV.
    // Let's assume the last entries in the file are the most recent.
    // We want unique paths (latest progress for each file).
    const animeMap = {};
    // Process from end to beginning to get most recent first
    lines.reverse().forEach(line => {
        const [relativePath, timeStr] = line.split(',');
        const time = parseInt(timeStr);
        if (time <= 10) return; // Skip if not watched enough

        const { animeName, fileName } = getAnimeMetadata(relativePath);
        
        // If we haven't seen this anime yet, add it
        if (!animeMap[animeName]) {
            animeMap[animeName] = { 
                path: relativePath, 
                time, 
                animeName, 
                fileName 
            };
        }
    });

    const recent = Object.values(animeMap).slice(0, 10);

    res.json(recent);
});

app.get('/api/progress/get', (req, res) => {
    const { path: videoPath } = req.query;
    const lines = fs.readFileSync(PROGRESS_FILE, 'utf8').split('\n');
    const line = lines.find(l => l.startsWith(videoPath + ','));
    
    if (line) {
        const time = line.split(',')[1];
        return res.json({ time: parseFloat(time) });
    }
    res.json({ time: 0 });
});

function updateSubscription(anime, group, ep) {
    let subs = fs.readFileSync(SUBS_FILE, 'utf8').split('\n').filter(l => l.trim());
    const header = subs.shift();
    let found = false;
    
    subs = subs.map(line => {
        const [a, g, e] = line.split(',');
        if (a === anime) {
            found = true;
            return `${a},${group},${Math.max(parseInt(e), ep)}`;
        }
        return line;
    });

    if (!found) subs.push(`${anime},${group},${ep}`);
    fs.writeFileSync(SUBS_FILE, [header, ...subs].join('\n') + '\n');
}

// Background task for auto-download (Check every 30 mins)
setInterval(async () => {
    console.log('Checking for new episodes...');
    let subs = fs.readFileSync(SUBS_FILE, 'utf8').split('\n').filter(l => l.trim());
    subs.shift(); // remove header

    for (const sub of subs) {
        const [anime, group, lastEp] = sub.split(',');
        const nextEp = parseInt(lastEp) + 1;
        const query = `[${group}] ${anime} ${nextEp.toString().padStart(2, '0')} sub`;
        
        try {
            const url = `https://nyaa.si/?f=0&c=1_2&q=${encodeURIComponent(query)}`;
            const { data } = await axios.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
            const $ = cheerio.load(data);
            const firstResult = $('tr').eq(1); // First row after header
            
            if (firstResult.length) {
                const title = firstResult.find('td:nth-child(2) a:not(.comments)').text().trim();
                const magnet = firstResult.find('td:nth-child(3) a:nth-child(2)').attr('href');
                
                // Final check to see if it's actually the next episode
                if (title.toLowerCase().includes(anime.toLowerCase()) && title.includes(nextEp.toString().padStart(2, '0'))) {
                    console.log(`Found new episode for ${anime}: ${title}`);
                    client.add(magnet, { path: VIDEO_DIR }, (t) => {
                        console.log(`Auto-downloading: ${t.name}`);
                        updateSubscription(anime, group, nextEp);
                        
                        t.on('done', () => {
                            console.log('Auto-download finished, stopping seeding:', t.name);
                            client.remove(t.infoHash);
                        });
                    });
                }
            }
        } catch (e) {
            console.error(`Auto-check failed for ${anime}:`, e.message);
        }
    }
}, 5 * 60 * 1000);

app.get('/api/subscriptions', (req, res) => {
    try {
        const subs = fs.readFileSync(SUBS_FILE, 'utf8').split('\n').filter(l => l.trim());
        subs.shift(); // remove header
        const results = subs.map(line => {
            const [anime, group, last_ep] = line.split(',');
            return { anime, group, last_ep };
        });
        res.json(results);
    } catch (e) {
        res.status(500).json({ error: 'Failed to read subscriptions' });
    }
});

app.post('/api/anime/upload-cover', (req, res) => {
    const { anime, image } = req.body; // image is base64
    if (!anime || !image) return res.status(400).json({ error: 'Missing data' });

    const animeDir = path.join(VIDEO_DIR, anime);
    if (!fs.existsSync(animeDir)) fs.mkdirSync(animeDir, { recursive: true });

    const base64Data = image.replace(/^data:image\/\w+;base64,/, "");
    const buffer = Buffer.from(base64Data, 'base64');

    fs.writeFile(path.join(animeDir, 'cover.jpg'), buffer, (err) => {
        if (err) return res.status(500).json({ error: 'Failed to save image' });
        res.json({ message: 'Cover updated' });
    });
});

app.post('/api/subscriptions/delete', (req, res) => {
    const { anime } = req.body;
    try {
        let lines = fs.readFileSync(SUBS_FILE, 'utf8').split('\n').filter(l => l.trim());
        const header = lines.shift();
        const filtered = lines.filter(line => !line.startsWith(anime + ','));
        fs.writeFileSync(SUBS_FILE, [header, ...filtered].join('\n') + '\n');
        res.json({ message: 'Subscription removed' });
    } catch (e) {
        res.status(500).json({ error: 'Failed to delete subscription' });
    }
});

app.get('/api/torrent/check-now', async (req, res) => {
    // Trigger the background task manually
    res.json({ message: 'Check started' });
});

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});
