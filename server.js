const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = 'mathvidya-secret-key-change-in-prod'; // Simple secret for dev

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname))); // Serve specific frontend file
app.use('/uploads', express.static(path.join(__dirname, 'uploads'))); // Serve uploads

// Ensure upload directories exist
const uploadDir = path.join(__dirname, 'uploads');
const dataDir = path.join(__dirname, 'data');

if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir);
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir);

// Configure Multer for file uploads
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, 'uploads/');
    },
    filename: (req, file, cb) => {
        // Safe filename
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, uniqueSuffix + path.extname(file.originalname));
    }
});
const upload = multer({ storage: storage });

// Database (JSON File based)
const DB_FILE = path.join(dataDir, 'db.json');
const USERS_FILE = path.join(dataDir, 'users.json');

const initDB = () => {
    if (!fs.existsSync(DB_FILE)) {
        fs.writeFileSync(DB_FILE, JSON.stringify({ donations: [], teachers: [], uploads: [] }, null, 2));
    }
    if (!fs.existsSync(USERS_FILE)) {
        // Create demo accounts
        const demoUsers = [
            {
                id: 1,
                name: 'Admin User',
                email: 'admin@mathvidya.com',
                password: bcrypt.hashSync('admin123', 10),
                role: 'admin',
                createdAt: new Date().toISOString()
            },
            {
                id: 2,
                name: 'John Student',
                email: 'student@mathvidya.com',
                password: bcrypt.hashSync('student123', 10),
                role: 'student',
                createdAt: new Date().toISOString()
            },
            {
                id: 3,
                name: 'Dr. Sarah Professor',
                email: 'professor@mathvidya.com',
                password: bcrypt.hashSync('professor123', 10),
                role: 'professor',
                createdAt: new Date().toISOString()
            }
        ];
        fs.writeFileSync(USERS_FILE, JSON.stringify({ users: demoUsers }, null, 2));
    }
};
initDB();

const readDB = () => {
    if (!fs.existsSync(DB_FILE)) {
        return { donations: [], teachers: [], uploads: [], config: { upiId: 'mathvidya@upi', merchantName: 'MathVidya' } };
    }
    const data = JSON.parse(fs.readFileSync(DB_FILE));
    if (!data.config) data.config = { upiId: 'mathvidya@upi', merchantName: 'MathVidya' };
    return data;
};
const writeDB = (data) => fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));

const readUsers = () => JSON.parse(fs.readFileSync(USERS_FILE));
const writeUsers = (data) => fs.writeFileSync(USERS_FILE, JSON.stringify(data, null, 2));

// --- Config Routes ---

app.get('/api/admin/config', (req, res) => {
    try {
        const db = readDB();
        res.json({ success: true, config: db.config });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error loading config' });
    }
});

app.post('/api/admin/config', (req, res) => {
    try {
        const { upiId, merchantName } = req.body;
        const db = readDB();
        db.config = { upiId, merchantName };
        writeDB(db);
        res.json({ success: true, message: 'Settings updated!' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error saving config' });
    }
});

// --- Auth Routes ---

const otpStore = {}; // Temporary store for OTPs { email: otp }

// Email Configuration (Real World Integration)
const nodemailer = require('nodemailer');

// Replace these with your actual email credentials for Real World use
const transporter = nodemailer.createTransport({
    service: 'gmail', // or your SMTP provider
    auth: {
        user: 'your-email@gmail.com', // PUT YOUR REAL EMAIL HERE
        pass: 'your-app-password'     // PUT YOUR GMAIL APP PASSWORD HERE
    }
});

async function sendRealEmail(to, subject, text) {
    try {
        await transporter.sendMail({
            from: 'MathVidya <no-reply@mathvidya.com>',
            to,
            subject,
            text
        });
        console.log(`✅ Email sent successfully to ${to}`);
        return true;
    } catch (error) {
        // Fallback for development/demo
        return false;
    }
}

// Send OTP Route
app.post('/api/auth/send-otp', async (req, res) => {
    try {
        const { email } = req.body;
        if (!email) return res.status(400).json({ success: false, message: 'Email required' });

        const userData = readUsers();
        if (userData.users.find(u => u.email === email)) {
            return res.status(400).json({ success: false, message: 'User already exists' });
        }

        // Generate 6-digit OTP
        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        otpStore[email] = otp;

        // Log for Demo/Dev
        console.log(`\n=================================================`);
        console.log(`🔐 REGISTRATION OTP FOR: ${email}`);
        console.log(`👉 CODE: ${otp}`);
        console.log(`=================================================\n`);

        // Try Real World Email
        const emailSent = await sendRealEmail(email, 'MathVidya Verification Code', `Your OTP is: ${otp}. Valid for 5 minutes.`);

        // Determine message based on email success
        const msg = emailSent
            ? 'OTP sent to your email inbox!'
            : 'OTP generated! check the server console details.';

        res.json({ success: true, message: msg });

        // Clear after 5 mins
        setTimeout(() => delete otpStore[email], 5 * 60 * 1000);

    } catch (error) {
        console.error("OTP Error:", error);
        res.status(500).json({ success: false, message: 'Error generating OTP' });
    }
});

// Serve Admin Page
app.get('/admin', (req, res) => {
    res.sendFile(path.join(__dirname, 'admin.html'));
});

// Serve Role Dashboards
app.get('/student-dashboard', (req, res) => {
    res.sendFile(path.join(__dirname, 'student.html'));
});

app.get('/professor-dashboard', (req, res) => {
    res.sendFile(path.join(__dirname, 'professor.html'));
});

// Register with OTP
app.post('/api/auth/register', async (req, res) => {
    try {
        const { name, email, password, otp, role } = req.body;

        if (otpStore[email] !== otp) {
            return res.status(400).json({ success: false, message: 'Invalid or Expired OTP' });
        }

        const hashedPassword = await bcrypt.hash(password, 10);
        const userData = readUsers();

        const newUser = {
            id: Date.now(),
            name,
            email,
            password: hashedPassword,
            role: role || 'student', // Default to student
            createdAt: new Date().toISOString()
        };

        userData.users.push(newUser);
        writeUsers(userData);

        delete otpStore[email]; // Clear OTP

        res.json({ success: true, message: 'Registration successful! Please login.' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Server error during registration' });
    }
});

// Login - Send OTP
app.post('/api/auth/login', async (req, res) => {
    try {
        const { email, password } = req.body;
        const userData = readUsers();
        const user = userData.users.find(u => u.email === email);

        if (!user) {
            return res.status(400).json({ success: false, message: 'User not found' });
        }

        const passwordMatch = await bcrypt.compare(password, user.password);
        if (!passwordMatch) {
            return res.status(400).json({ success: false, message: 'Invalid password' });
        }

        // Generate and send OTP
        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        otpStore[email] = otp;

        // Log for Demo/Dev
        console.log(`\n=================================================`);
        console.log(`🔐 LOGIN OTP FOR: ${email}`);
        console.log(`👉 CODE: ${otp}`);
        console.log(`=================================================\n`);

        // Try Real World Email
        const emailSent = await sendRealEmail(email, 'MathVidya Login Code', `Your login OTP is: ${otp}. Do not share this code.`);

        // Clear OTP after 5 minutes
        setTimeout(() => delete otpStore[email], 5 * 60 * 1000);

        const msg = emailSent
            ? 'OTP sent to your email!'
            : 'OTP sent! Check server console for code.';

        res.json({
            success: true,
            requiresOTP: true,
            message: msg
        });

    } catch (e) {
        console.error(e);
        res.status(500).json({ success: false, message: 'Login error' });
    }
});

// Verify Login OTP
app.post('/api/auth/verify-login', async (req, res) => {
    try {
        const { email, otp } = req.body;

        if (otpStore[email] !== otp) {
            return res.status(400).json({ success: false, message: 'Invalid or expired OTP' });
        }

        const userData = readUsers();
        const user = userData.users.find(u => u.email === email);

        if (!user) {
            return res.status(400).json({ success: false, message: 'User not found' });
        }

        delete otpStore[email]; // Clear OTP

        const token = jwt.sign({ userId: user.id }, JWT_SECRET, { expiresIn: '7d' });

        res.json({
            success: true,
            token,
            user: { id: user.id, name: user.name, email: user.email, role: user.role }
        });
    } catch (e) {
        console.error(e);
        res.status(500).json({ success: false, message: 'Verification error' });
    }
});

// --- Resource & Admin Routes ---

// List Resources
app.get('/api/resources', (req, res) => {
    try {
        const db = readDB();
        res.json({ success: true, resources: db.uploads.reverse() });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error fetching resources' });
    }
});

// Admin Dashboard Data (Files + Finances + Usage)
app.get('/api/admin/dashboard', (req, res) => {
    try {
        const db = readDB();
        const users = readUsers();

        // File Details
        const fullData = db.uploads.map(file => ({
            ...file,
            serverPath: path.resolve(__dirname, 'uploads', file.filename),
            storageLocation: 'Local Disk (uploads/ folder)'
        }));

        // Financial Stats
        const totalDonations = db.donations.reduce((sum, d) => sum + parseInt(d.amount || 0), 0);

        // Disk Usage
        const uploadsSize = getDirSize(path.join(__dirname, 'uploads'));
        const uploadsSizeMB = (uploadsSize / (1024 * 1024)).toFixed(2);

        // Stats Object
        const stats = {
            totalFiles: db.uploads.length,
            totalUsers: users.users.length,
            totalDonationsValue: totalDonations,
            totalDonationsCount: db.donations.length,
            diskUsage: `${uploadsSizeMB} MB`,
            visitorCount: db.visitorCount || 0,
            currency: 'INR'
        };

        // Helper to filter pending
        const pendingDonations = db.donations ? db.donations.filter(d => d.status === 'pending') : [];

        res.json({ success: true, files: fullData, stats, pendingDonations });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error fetching admin data' });
    }
});

// Admin Monthly Report
app.get('/api/admin/report', (req, res) => {
    try {
        const { month, year } = req.query; // 1-12, YYYY
        const db = readDB();
        const users = readUsers();

        const currentMonth = month ? parseInt(month) - 1 : new Date().getMonth();
        const currentYear = year ? parseInt(year) : new Date().getFullYear();

        const filterByMonth = (dateStr) => {
            const d = new Date(dateStr);
            return d.getMonth() === currentMonth && d.getFullYear() === currentYear;
        };

        const newUsers = users.users.filter(u => filterByMonth(u.createdAt)).length;
        const newUploads = db.uploads.filter(u => filterByMonth(u.date)).length;
        const monthDonations = db.donations.filter(d => filterByMonth(d.date));
        const totalDonated = monthDonations.reduce((sum, d) => sum + parseInt(d.amount || 0), 0);

        res.json({
            success: true,
            period: `${currentMonth + 1}/${currentYear}`,
            newUsers,
            newUploads,
            donationCount: monthDonations.length,
            totalCollected: totalDonated,
            visitorCount: db.visitorCount || 0 // Total visitors is cumulative usually
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error generating report' });
    }
});

// --- Course Routes ---

// List Courses
app.get('/api/courses', (req, res) => {
    try {
        const db = readDB();
        res.json({ success: true, courses: db.courses || [] });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error fetching courses' });
    }
});

// Create Course (Admin)
app.post('/api/courses', (req, res) => {
    try {
        const { title, description, link, schedule } = req.body;
        if (!title || !link) return res.status(400).json({ success: false, message: 'Title and Link required' });

        const db = readDB();
        if (!db.courses) db.courses = [];

        const newCourse = {
            id: Date.now(),
            title,
            description: description || 'No description',
            link,
            schedule: schedule || 'Self-paced',
            createdAt: new Date().toISOString()
        };

        db.courses.push(newCourse);
        writeDB(db);

        res.json({ success: true, message: 'Course launched successfully!', course: newCourse });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Server error creating course' });
    }
});

// Upload File
app.post('/api/upload', upload.single('file'), (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ success: false, message: 'No file uploaded.' });
        }

        const { type, university, subject, authorName } = req.body;
        const db = readDB();

        const newUpload = {
            id: Date.now(),
            filename: req.file.filename,
            originalName: req.file.originalname,
            type,
            university,
            subject,
            authorName: authorName || 'Anonymous',
            size: req.file.size,
            date: new Date().toISOString()
        };

        db.uploads.push(newUpload);
        writeDB(db);

        res.json({ success: true, message: 'File uploaded successfully!', data: newUpload });
    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, message: 'Server error processing upload.' });
    }
});

// --- Other Routes ---

// Donation (UTR Based)
app.post('/api/donate', (req, res) => {
    try {
        const { amount, paymentMethod, utr } = req.body;
        const db = readDB();

        db.donations.push({
            id: Date.now().toString(),
            amount,
            currency: 'INR',
            method: paymentMethod || 'UPI',
            utr: utr || 'N/A',
            status: 'pending', // Pending Admin Verification
            date: new Date().toISOString()
        });

        writeDB(db);
        res.json({ success: true, message: 'Payment submitted for verification!' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Server error processing donation.' });
    }
});

// Verify Donation (Admin)
app.post('/api/admin/verify-donation', (req, res) => {
    try {
        const { donationId, action } = req.body; // action: 'approve' or 'reject'
        const db = readDB();
        const donation = db.donations.find(d => d.id === donationId);

        if (!donation) return res.status(404).json({ success: false, message: 'Donation not found' });

        if (action === 'approve') {
            donation.status = 'verified';
        } else if (action === 'reject') {
            donation.status = 'rejected';
        }

        writeDB(db);
        res.json({ success: true, message: `Donation ${action}d successfully!` });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Server error verifying.' });
    }
});

// Teacher Application
app.post('/api/teacher-apply', (req, res) => {
    try {
        const { name, experience, subjects } = req.body;
        const db = readDB();
        db.teachers.push({
            name,
            experience,
            subjects,
            status: 'pending',
            date: new Date().toISOString()
        });
        writeDB(db);
        res.json({ success: true, message: 'Application submitted successfully! We will contact you soon.' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Server error processing application.' });
    }
});

// Stats Endpoint
app.get('/api/stats', (req, res) => {
    const db = readDB();
    res.json({
        totalUploads: db.uploads.length,
        totalDonations: db.donations.length,
        totalTeachers: db.teachers.length
    });
});

// Start Server
app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
    console.log(`Local uploads saved to: ${uploadDir}`);
});
