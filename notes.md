============================ **commands** ==============================

this is for database studio we will use it in root **(clipsai)** that don't interapt with other porjects

`npx prisma studio --url "postgresql://postgres:admin@localhost:5432/clipsai"`

For a full reset later:

```
alembic downgrade base
alembic upgrade head
```

db migration  
`lembic upgrade head`

Flush Redis (Clear all pending tasks)

Run this command in your terminal to delete all queued jobs from Redis:

`redis-cli flushall`

this is for worker - only for mac

`celery -A app.celery_app worker --loglevel=info -P solo`

upload file 10 mins video processing time is about 3 mins
while youtube video link 10 mins video processing time is about 5 mins
defends on video graphics in cropping phase now for 12 mins video it take 2.5 mins thats insan

### my acheivement:

1. decreased processing time to 80%
2. improved cropping system to fast and accurate
3. optimized the starage system - reducing storage usage by 70%
4. improved the prompt for finding clips - it now more accurate and relevant
5. integrated youtube link - that can process youtube videos
6. created new two workflow for youtube - with captions & without captions

============================ **Editor hybrid plan** =====================

Full step-by-step plan: `[editor-plan.md](./editor-plan.md)`  
Editor state contract: `web_clipsai/lib/editor-state.ts`

**Current phase:** Phase 1 complete → **freeze EditorStateV1** → start Phase 2 (backend)

============================ **Tasks** =================================

[✅] Fix overloading in my-clips page - frontend
[✅] Improve upload video and processing steps - fontend
[✅] Fix the websocket why its not working properly
[✅] Notifications system - when processing completes or fails shows Notifications at top navbar
[✅] search about whisperx why taking more time on transcribing video - api
    add languages in request api that speed up whisperx
    Fix FFmpeg + torchcodec on the machine
[✅] improve YOLO cropping and remove falback cropping
    multi layout intelagence
[✅] add grid system in YOLO cropping for two are more speakers at screen
[✅] Improve the WisperX, decrease its processing timing 
[✅] imporve clips finding prompt

[✅] Fixed whisper by integrating assemblyAI for transcribing video
[✅] Fixed YOLO cropping reduse frames to 5 per second - redused processing time to 60%

[✅] integrate youtube link - that can process youtube videos
[✅] created new two workflow for youtube 
[✅] Fixed the miss matching of clips and their caption file 
[✅] fixed the captions and video title that matchs with video

[✅] clips Editor - that include 
    [✅] edit page
    [✅] captions edition,
    [✅] Timeline
    [✅] overlay captions on video live preview
    [✅] Pre sets styling templetes for captions overlay on video
    [✅] uploading assets and overlaying on video with full control (increase decrease sizing, croping, moving, rotating,) full canvas based control
    [✅] end to end developed from preview to export and saving clips

[✅] integrate storage system  

Phase 2

[] Improve the cropping and fix all the grid layout issues [] Bulk Editing for clips     user can edit one clips and apply that editing to other all/selected clips
[] Clips Editor - Phase 2
    [] b-roll
    [] trimming, adding affects, transitions, 
    [] music, sound effects, 
    [] voice inhancing
    [] captions transcribing to other languages
    [] AI Voices for other translated languages

[] Vioce studio - that include
    text to speech,
    voice changer,
    translating voice to other languages and change voice
[] Help - AI Helpper - that include
    solve user problems
    contact us if issue need
    understand to user how system works
    describing features and where to finding

[] Share and Schedule system
    user can directly publish/Schedule to youtube, tiktok, instagram, facebook

[] 

================================= **Market analysis** =============================
To capture the market today, the ultimate content creation software must solve the biggest current pain point: **multi-platform friction**. Creators no longer just make videos or write articles; they run cross-platform media empires across TikTok, YouTube, Instagram, Substack, and LinkedIn.

The software you should build is an **AI-Native, Omni-Channel Content Engine**.

Here is how this software would look and function based on today's market demands:

## Core Identity: The Multi-Format Workspace

Instead of forcing creators to use separate tools for video editing, writing, and graphic design, your software uses a unified "Source Asset" workflow.

- **Single-Input, Multi-Output:** 
You upload one long-form video or text asset. The software automatically generates short-form clips, blog posts, newsletters, and social media carousels.
- **Context-Aware AI:**
The AI does not just copy-paste. It rewrites and reformats the content to fit the specific culture, aspect ratio, and algorithm of each platform.
- **Interactive Timeline:** 
A timeline that displays video, audio, text transcripts, and visual graphics simultaneously, allowing you to edit the video by simply editing the text script.



## Key Features Driven by Today's Market

- **Dynamic Hook Generator:** Uses real-time trending data to suggest the first 3 seconds of video scripts or opening lines for articles to maximize viewer retention.
- **Authentic AI Voice & Face Cloning:** Allows creators to fix audio mistakes or generate international language dubs using their own verified voice and likeness.
- **Unified Engagement Dashboard:** A single inbox to read and reply to comments from YouTube, TikTok, and Instagram, powered by an AI assistant that drafts contextual replies in the creator's voice.
- **Copyright & Compliance Shield:** Automatically scans background music, video clips, and generated text against current platform monetization guidelines to prevent copyright strikes before publishing.



## The Business Model

- **Freemium Tier:** Free access to basic editing and 3 AI generations per month to build a massive user base.
- **Pro Tier:** Paid monthly subscription for unlimited multi-platform exporting, high-definition AI rendering, and advanced team collaboration tools.
- **Compute-Based Add-ons:** A pay-as-you-go credit system for heavy AI tasks like instant video translation or deep-fake avatar generatio

=============================================================================



What you run
Mac (this machine)
Terminal 1 — backend (repo root, where docker-compose.yml is):

cd /Users/mac/Developer/clipsAI
docker compose up
If Docker rebuilds, a line like No matching distribution found for torchcodec==0.7.0 followed by skipped is expected on Apple Silicon. It is not a failed build.

Terminal 2 — frontend:

cd /Users/mac/Developer/clipsAI/web_clipsai
npm install
npm run dev
What	URL
App
http://localhost:3000
API
http://localhost:8000
API docs
http://localhost:8000/docs
You do not need python on the Mac.

Windows laptop (this is the point of Docker)
Install Docker Desktop (WSL2) and Node 20. Do not pip install the API on Windows.

In PowerShell or Git Bash, from the cloned repo root:

cd path\to\clipsAI
copy api_clipsai\.env.example api_clipsai\.env
REM fill keys in api_clipsai\.env
docker compose up --build
Other terminal:

cd path\to\clipsAI\web_clipsai
npm install
npm run dev
Same URLs: http://localhost:3000 and http://localhost:8000.

On Windows Docker (linux/amd64) torchcodec 0.7.0 usually does install. Either way, Postgres, Redis, FFmpeg, Torch, and YOLO stay inside containers so the laptop does not fight Python wheels.