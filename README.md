# AnimeProv 🎌

AnimeProv is a premium, high-performance anime streaming and downloading platform built with Node.js and Vite. It features a sleek glassmorphism UI, integrated torrent streaming, and automated episode tracking.

## ✨ Features

- **Glassmorphism UI**: A modern, beautiful, and responsive interface designed for the best viewing experience.
- **Direct Torrent Streaming**: Stream anime directly from magnets using WebTorrent—no need to wait for full downloads.
- **Auto-Resume**: Automatically saves your playback progress and allows you to resume exactly where you left off.
- **Smart Subtitles**: Supports external `.vtt`/`.srt` files and extracts embedded subtitles from `.mkv` files on-the-fly using FFmpeg.
- **Auto-Subscriptions**: Subscribe to your favorite series; the platform automatically checks for and downloads new episodes from Nyaa.si in the background.
- **Cover Art**: Custom cover art support for your local library.

---

## 🛠️ Prerequisites

Before you begin, ensure you have the following installed:

- **Node.js**: [Download and Install Node.js](https://nodejs.org/) (v16+ recommended).
- **FFmpeg**: Essential for subtitle extraction and video processing.
    - **Windows**: [Download FFmpeg](https://ffmpeg.org/download.html), extract it, and add the `bin` folder to your System PATH.
    - **Linux**: `sudo apt install ffmpeg`
    - **macOS**: `brew install ffmpeg`

---

## 🚀 Getting Started

### 1. Clone the Repository
```bash
git clone https://github.com/redxyoussef01/AnimeProv.git
cd AnimeProv
```

### 2. Install Dependencies
You need to install dependencies for the root, the server, and the client.

**Root:**
```bash
npm install
```

**Server:**
```bash
cd server
npm install
cd ..
```

**Client:**
```bash
cd client
npm install
cd ..
```

### 3. Running the Application
You can start both the server and the client simultaneously using the provided batch file or the npm command.

**Option A: Using the Batch File (Windows)**
Simply double-click `run.bat` in the root directory.

**Option B: Using NPM**
```bash
npm run dev
```

The application will be available at:
- **Frontend**: `http://localhost:5173`
- **Backend API**: `http://localhost:3001`

---

## 📂 Project Structure

- `client/`: React/Vite frontend source code and styles.
- `server/`: Express backend, torrent management, and API logic.
- `videos/`: The default directory where your anime files and downloads are stored.
- `server/progress.csv`: Persistent storage for your watch history.
- `server/subscriptions.csv`: List of series you are currently tracking for new episodes.

---

## 📝 License

This project is licensed under the ISC License.

---

*Enjoy your anime journey with AnimeProv!* 🍿
