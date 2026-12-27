import express from 'express';
import cors from 'cors';
import http from 'http';
import { Server } from 'socket.io';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
dotenv.config();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB = path.join(__dirname, '../data.json');
const SECRET = process.env.JWT_SECRET || 'change-this-demo-secret-before-production';
const app = express(); app.use(cors({origin:true})); app.use(express.json());
const server = http.createServer(app); const io = new Server(server,{cors:{origin:'*'}});
const fresh = () => ({users:[], balls:[], chats:[], predictions:[], nextSeq:1});
let db = fs.existsSync(DB) ? JSON.parse(fs.readFileSync(DB,'utf8')) : fresh();
function save(){fs.mkdirSync(path.dirname(DB),{recursive:true});fs.writeFileSync(DB,JSON.stringify(db,null,2));}
function tokenFor(user){return jwt.sign({id:user.id,email:user.email,role:user.role,name:user.name},SECRET,{expiresIn:'7d'});}
function auth(req,res,next){const h=req.headers.authorization||'';try{req.user=jwt.verify(h.replace(/^Bearer\s+/i,''),SECRET);next();}catch{return res.status(401).json({error:'Please log in first'});}}
function admin(req,res,next){if(req.user?.role!=='admin')return res.status(403).json({error:'Admin access required'});next();}
const match={id:'demo',title:'India vs Australia',teamA:'India',teamB:'Australia',status:'LIVE',venue:'Krikbuzz Arena',innings:1};
const names=['Rohit Sharma','Shubman Gill','Virat Kohli','KL Rahul','Hardik Pandya','Ravindra Jadeja','Jasprit Bumrah','Mohammed Siraj','Kuldeep Yadav','Suryakumar Yadav','Arshdeep Singh'];
function legalOvers(balls){return `${Math.floor(balls/6)}.${balls%6}`;}
function score(){const inningsBalls=db.balls.filter(b=>b.innings===1);const runs=inningsBalls.reduce((s,b)=>s+b.totalRuns,0);const wickets=inningsBalls.filter(b=>b.wicket).length;const legal=inningsBalls.filter(b=>!b.extraType||b.extraType==='none').length;return {runs,wickets,overs:legalOvers(legal),legalBalls:legal,runRate:legal?(runs/(legal/6)).toFixed(2):'0.00'};}

function makeBall() {
    const s = score();

    if (s.legalBalls >= 120 || s.wickets >= 10) {
        match.status = 'COMPLETED';
        return false;
    }

    const legal = s.legalBalls;
    const over = Math.floor(legal / 6);
    const outcomes = [0, 1, 1, 1, 2, 2, 3, 4, 4, 6, 0, 1];

    let totalRuns = outcomes[Math.floor(Math.random() * outcomes.length)];
    let wicket = Math.random() < 0.055;
    let extraType = 'none';

    if (Math.random() < 0.035) {
        extraType = 'wide';
        totalRuns = 1;
    }

    if (wicket) totalRuns = 0;

    const batter = names[Math.min(Math.floor(legal / 4), 10)];
    const bowler = ['Jasprit Bumrah', 'Pat Cummins', 'Mitchell Starc', 'Ravindra Jadeja'][over % 4];

    const ball = {
        seq: db.nextSeq++,
        matchId: 'demo',
        innings: 1,
        over,
        ballInOver: legal % 6 + 1,
        batter,
        bowler,
        runs: wicket ? 0 : totalRuns,
        totalRuns: wicket ? 0 : totalRuns,
        wicket,
        extraType,
        timestamp: new Date().toISOString(),
        commentary: null
    };

    db.balls.push(ball);
    save();

    io.to('match:demo').emit('ball', {
        type: 'ball',
        ...ball,
        score: score()
    });

    generateCommentary(ball).then(commentary => {
        ball.commentary = commentary;
        save();
        io.to('match:demo').emit('commentary', {
            seq: ball.seq,
            commentary
        });
    });

    scorePredictions(over);

    const updatedScore = score();

    if (updatedScore.legalBalls >= 120 || updatedScore.wickets >= 10) {
        match.status = 'COMPLETED';
    }

    return true;
}

async function generateCommentary(ball){const prompt=`Write one short, energetic cricket commentary line using only these facts: batter ${ball.batter}, bowler ${ball.bowler}, runs ${ball.totalRuns}, wicket ${ball.wicket}. Do not add other statistics.`;if(process.env.GEMINI_API_KEY){try{const r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${process.env.GEMINI_API_KEY}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({contents:[{parts:[{text:prompt}]}]})});const j=await r.json();const t=j.candidates?.[0]?.content?.parts?.[0]?.text;if(t)return t.trim();}catch{}}
return ball.wicket?`OUT! ${ball.batter} is dismissed by ${ball.bowler}. A big moment in the match!`:ball.totalRuns===6?`SIX! ${ball.batter} launches ${ball.bowler} over the boundary!`:ball.totalRuns===4?`FOUR! ${ball.batter} finds the boundary against ${ball.bowler}.`:`${ball.totalRuns} run${ball.totalRuns===1?'':'s'} from ${ball.bowler}; ${ball.batter} keeps the innings moving.`;}
function scorePredictions(over){const overBalls=db.balls.filter(b=>b.innings===1&&b.over===over);if(overBalls.filter(b=>!b.extraType||b.extraType==='none').length<6)return;const runs=overBalls.reduce((s,b)=>s+b.totalRuns,0);const actual=runs<=5?'0-5':runs<=10?'6-10':'11+';db.predictions.filter(p=>p.innings===1&&p.over===over&&!p.scored).forEach(p=>{const buckets=['0-5','6-10','11+'];const diff=Math.abs(buckets.indexOf(p.bucket)-buckets.indexOf(actual));p.points=p.bucket===actual?10:diff===1?3:0;p.scored=true;});save();io.to('match:demo').emit('leaderboard',{leaderboard:leaderboard()});}
function leaderboard(){const totals={};db.predictions.forEach(p=>{totals[p.userName]=(totals[p.userName]||0)+(p.points||0)});return Object.entries(totals).map(([name,points])=>({name,points})).sort((a,b)=>b.points-a.points).slice(0,20);}
app.get('/api/health',(req,res)=>res.json({status:'ok'}));
app.post('/api/auth/signup',async(req,res)=>{const {email,password,name}=req.body||{};if(!email||!password||!name||password.length<6)return res.status(400).json({error:'Name, email and password (6+ characters) are required'});if(db.users.some(u=>u.email===email.toLowerCase()))return res.status(409).json({error:'Email already registered'});const user={id:Date.now().toString(),email:email.toLowerCase(),name,role:email.toLowerCase()===(process.env.ADMIN_EMAIL||'admin@krikbuzz.demo')?'admin':'fan',password:await bcrypt.hash(password,10)};db.users.push(user);save();res.json({token:tokenFor(user),user:{id:user.id,email:user.email,name:user.name,role:user.role}});});
app.post('/api/auth/login',async(req,res)=>{const {email,password}=req.body||{};const user=db.users.find(u=>u.email===String(email||'').toLowerCase());if(!user||!await bcrypt.compare(password||'',user.password))return res.status(401).json({error:'Invalid email or password'});res.json({token:tokenFor(user),user:{id:user.id,email:user.email,name:user.name,role:user.role}});});
app.get('/api/matches',(req,res)=>res.json({matches:[{...match,score:score()}]}));
app.get('/api/matches/:id/balls',(req,res)=>{if(req.params.id!=='demo')return res.status(404).json({error:'Match not found'});const since=Number(req.query.since||0);res.json({balls:db.balls.filter(b=>b.seq>since)});});

app.post('/api/matches/:id/predictions', auth, (req, res) => {
    const { innings, over, bucket } = req.body || {};

    if (
        req.params.id !== 'demo' ||
        !['0-5', '6-10', '11+'].includes(bucket)
    ) {
        return res.status(400).json({
            error: 'Invalid prediction'
        });
    }

    const current = score().legalBalls;
    const currentOver = Math.floor(current / 6);

    // The current over is open only before its first delivery.
    // During an over, fans can predict the next over.
    const nextPredictableOver =
        current % 6 === 0
            ? currentOver
            : currentOver + 1;

    if (Number(over) !== nextPredictableOver) {
        return res.status(409).json({
            error: 'Predictions lock when the over starts'
        });
    }

    if (
        db.predictions.some(p =>
            p.userId === req.user.id &&
            p.innings === Number(innings) &&
            p.over === Number(over)
        )
    ) {
        return res.status(409).json({
            error: 'You already predicted this over'
        });
    }

    db.predictions.push({
        userId: req.user.id,
        userName: req.user.name,
        innings: Number(innings),
        over: Number(over),
        bucket,
        points: 0,
        scored: false
    });

    save();

    res.json({
        message: 'Prediction saved',
        prediction: { innings, over, bucket }
    });
});

app.get('/api/matches/:id/leaderboard',(req,res)=>res.json({leaderboard:leaderboard()}));
const rate=new Map();const badWords=['fuck','shit','bitch','idiot'];
app.post('/api/matches/:id/chat',auth,(req,res)=>{const text=String(req.body?.text||'').trim();if(!text||text.length>300)return res.status(400).json({error:'Message must be 1–300 characters'});const now=Date.now();const recent=(rate.get(req.user.id)||[]).filter(t=>now-t<10000);if(recent.length>=5)return res.status(429).json({error:'Rate limit: maximum 5 messages per 10 seconds'});rate.set(req.user.id,[...recent,now]);if(badWords.some(w=>text.toLowerCase().includes(w)))return res.status(422).json({error:'Message blocked by moderation'});const msg={id:now+Math.random(),user:req.user.name,text,createdAt:new Date().toISOString()};db.chats.push(msg);db.chats=db.chats.slice(-300);save();io.to('match:demo').emit('chat',msg);res.json({message:msg});});
app.get('/api/matches/:id/chat',(req,res)=>res.json({messages:db.chats.slice(-50)}));
app.post('/api/matches/:id/ask',async(req,res)=>{const q=String(req.body?.question||'').toLowerCase();const balls=db.balls;const batterRuns={};balls.forEach(b=>{batterRuns[b.batter]=(batterRuns[b.batter]||0)+b.runs;});const top=Object.entries(batterRuns).sort((a,b)=>b[1]-a[1])[0];let answer;if(/top scorer|most runs|highest run/.test(q))answer=top?`${top[0]} is the top scorer in the stored demo data with ${top[1]} runs.`:'No batting data is available yet.';else if(/score|how many runs|wicket|overs/.test(q)){const s=score();answer=`The stored demo score is ${match.teamA} ${s.runs}/${s.wickets} in ${s.overs} overs. Run rate: ${s.runRate}.`;}else if(/last ball|latest ball|last delivery/.test(q)){const b=balls.at(-1);answer=b?`The latest stored delivery: ${b.batter} scored ${b.totalRuns} run(s) against ${b.bowler}${b.wicket?', and a wicket fell':''}.`:'No deliveries have been recorded yet.';}else answer='I can answer questions about the current stored score, top scorer, and latest delivery. I do not have enough verified match data to answer that question.';if(process.env.GEMINI_API_KEY){/* Deterministic database answers intentionally take priority to prevent invented stats. */}res.json({answer});});
app.post('/api/matches/:id/simulate',auth,admin,(req,res)=>{makeBall();res.json({message:'Ball simulated',score:score()});});
io.on('connection',socket=>{socket.on('joinMatch',({matchId='demo',since=0}={})=>{if(matchId!=='demo')return;socket.join('match:demo');db.balls.filter(b=>b.seq>Number(since)).forEach(b=>socket.emit('ball',{type:'ball',...b,score:score()}));socket.emit('chatHistory',{messages:db.chats.slice(-30)});});});
if(db.balls.length===0){for(let i=0;i<6;i++)makeBall();}
const simulatorTimer = setInterval(() => {
    const currentScore = score();

    if (currentScore.legalBalls >= 120 || currentScore.wickets >= 10) {
        match.status = 'COMPLETED';
        clearInterval(simulatorTimer);
        return;
    }

    makeBall();
}, 3000);
const PORT=process.env.PORT||4000;server.listen(PORT,()=>console.log(`Krikbuzz API running at http://localhost:${PORT}`));
