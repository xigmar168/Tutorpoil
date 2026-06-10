// ============================
// App State
// ============================
const state = {
    mode: null, // 'online' or 'onsite'
    teacherList: [],
    studentData: [], // [{grade, name}]
    subjectList: [],
    selectedTeacher: '',
    studentCount: 0,
    teachingHours: 0,
    gradeList: ['ป.4', 'ป.5', 'ป.6', 'ม.1', 'ม.2', 'ม.3', 'ม.4', 'ม.5', 'ม.6'],
};

// Google Sheet IDs
const SHEETS = {
    subjects: '1vHWN9iDFRa711Mjftx0kbW5PnZvcEvZv39VpTCurHJY',
    online: {
        teachers: '12RgyM51XjwJMJPlsR-xgC8AEgrmBx1hiRjxzSWcnBBU',
        students: '127AFuuwTguTzamnPhbJceYBBaibV9LmY6R3v2542-pU',
    },
    onsite: {
        teachers: '1b1hpSBRlRSILasoMqLURLs9zIKTdUs-j56frczEYVfk',
        students: '1NWFP_6sKHxi3CPs_HnZMAD02csDktvkyfucfAXkaY88',
    },
};

const APPS_SCRIPT_URLS = {
    online: 'https://script.google.com/macros/s/AKfycbz8cyW-folSwNTCRL5RTSwgZd35xnMJQTcAWnVoj__MO-vD7YFECCuW7Id4nXDC7cHe/exec',
    onsite: 'https://script.google.com/macros/s/AKfycbxRPLGO4bKSnIEl7TDzepS0eZQi_aI9hYs8I-UxYH8zBw2ejl0nueGcdO-hab5Vaw/exec',
};

// ============================
// Google Sheet Data Fetcher (via JSONP-like Google Visualization API)
// ============================
let jsonpCallbackCounter = 0;

function fetchSheetData(sheetId) {
    return new Promise((resolve, reject) => {
        const callbackName = `sheetCallback_${Date.now()}_${jsonpCallbackCounter++}`;
        const url = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:json;responseHandler:${callbackName}`;

        // Define the callback function on the global scope
        window[callbackName] = function (response) {
            // Clean up
            delete window[callbackName];
            const scriptEl = document.getElementById(callbackName);
            if (scriptEl) scriptEl.remove();

            if (response && response.table) {
                const rows = [];
                const cols = response.table.cols;
                response.table.rows.forEach(row => {
                    const rowData = [];
                    row.c.forEach((cell, idx) => {
                        rowData.push(cell ? (cell.v || '') : '');
                    });
                    rows.push(rowData);
                });
                resolve({ cols, rows });
            } else {
                reject(new Error('Invalid response from Google Sheets'));
            }
        };

        // Create script tag for JSONP
        const script = document.createElement('script');
        script.id = callbackName;
        script.src = url;
        script.onerror = () => {
            delete window[callbackName];
            script.remove();
            reject(new Error('Failed to load Google Sheet data'));
        };
        document.head.appendChild(script);

        // Timeout after 15 seconds
        setTimeout(() => {
            if (window[callbackName]) {
                delete window[callbackName];
                script.remove();
                reject(new Error('Google Sheet request timed out'));
            }
        }, 15000);
    });
}

// ============================
// Data Loaders
// ============================
async function loadTeachers(mode) {
    try {
        const data = await fetchSheetData(SHEETS[mode].teachers);
        // Teacher sheets have a single column of names
        state.teacherList = data.rows
            .map(r => String(r[0]).trim())
            .filter(name => name && name !== 'ครูผู้สอน' && name.length > 0);
        populateTeacherSelect();
        console.log(`Loaded ${state.teacherList.length} teachers for ${mode}`);
    } catch (err) {
        console.error('Error loading teachers:', err);
        Swal.fire({
            icon: 'error',
            title: 'เกิดข้อผิดพลาด',
            text: 'ไม่สามารถโหลดข้อมูลครูผู้สอนได้ กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ตและสิทธิ์การเข้าถึง Google Sheet',
            background: '#121830',
            color: '#f0f0f5',
        });
    }
}

async function loadStudents(mode) {
    try {
        const data = await fetchSheetData(SHEETS[mode].students);
        // Student sheets have: column 0 = ชั้นเรียน, column 1 = ชื่อนักเรียน
        state.studentData = data.rows
            .filter(r => r.length >= 2 && String(r[0]).trim() !== 'ชั้นเรียน' && String(r[0]).trim() !== '')
            .map(r => ({ grade: String(r[0]).trim(), name: String(r[1]).trim() }));
        console.log(`Loaded ${state.studentData.length} students for ${mode}`);
    } catch (err) {
        console.error('Error loading students:', err);
        Swal.fire({
            icon: 'error',
            title: 'เกิดข้อผิดพลาด',
            text: 'ไม่สามารถโหลดข้อมูลนักเรียนได้ กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ตและสิทธิ์การเข้าถึง Google Sheet',
            background: '#121830',
            color: '#f0f0f5',
        });
    }
}

async function loadSubjects() {
    try {
        const data = await fetchSheetData(SHEETS.subjects);
        state.subjectList = data.rows
            .map(r => String(r[0]).trim())
            .filter(name => name && name !== 'วิชา' && name.length > 0);
        console.log(`Loaded ${state.subjectList.length} subjects`);
    } catch (err) {
        console.error('Error loading subjects:', err);
    }
}

function populateTeacherSelect() {
    const sel = document.getElementById('teacher-select');
    sel.innerHTML = '<option value="">-- เลือกครูผู้สอน --</option>';
    state.teacherList.forEach(name => {
        const opt = document.createElement('option');
        opt.value = name;
        opt.textContent = name;
        sel.appendChild(opt);
    });
}

// ============================
// Mode Selection
// ============================
async function selectMode(mode) {
    state.mode = mode;

    // Add mode class to body
    document.body.classList.remove('onsite-mode');
    if (mode === 'onsite') {
        document.body.classList.add('onsite-mode');
    }

    // Update badge
    const badge = document.getElementById('mode-badge');
    if (mode === 'online') {
        badge.innerHTML = '<i class="fas fa-laptop"></i><span>Online</span>';
    } else {
        badge.innerHTML = '<i class="fas fa-school"></i><span>Onsite</span>';
    }

    // Switch pages
    document.getElementById('landing-page').classList.remove('active');
    setTimeout(() => {
        document.getElementById('form-page').classList.add('active');
    }, 100);

    // Reset form
    resetForm();

    // Set default datetime to now
    setDefaultDateTime();

    // Load data
    const loadingEl = showLoadingOverlay();
    await Promise.all([loadTeachers(mode), loadStudents(mode), loadSubjects()]);
    hideLoadingOverlay(loadingEl);
}

function goBack() {
    document.getElementById('form-page').classList.remove('active');
    setTimeout(() => {
        document.getElementById('landing-page').classList.add('active');
    }, 100);
    resetForm();
}

function resetForm() {
    state.selectedTeacher = '';
    state.studentCount = 0;
    state.teachingHours = 0;

    document.getElementById('teacher-select').value = '';

    document.querySelectorAll('.student-pill').forEach(btn => btn.classList.remove('active'));
    document.querySelectorAll('.hour-pill').forEach(btn => btn.classList.remove('active'));

    document.getElementById('section-reports').style.display = 'none';
    document.getElementById('submit-area').style.display = 'none';
    document.getElementById('student-reports-container').innerHTML = '';
    document.getElementById('fee-summary').style.display = 'none';

    // Reset datetime to now
    setDefaultDateTime();
}

// ============================
// DateTime
// ============================
function populateTimeSelects() {
    const hourSelect = document.getElementById('input-hour');
    const minuteSelect = document.getElementById('input-minute');

    if (!hourSelect || !minuteSelect) return;

    // Populate hours 00-23
    hourSelect.innerHTML = '<option value="" disabled>ชม.</option>';
    for (let h = 0; h < 24; h++) {
        const val = String(h).padStart(2, '0');
        const opt = document.createElement('option');
        opt.value = val;
        opt.textContent = val;
        hourSelect.appendChild(opt);
    }

    // Populate minutes 00-59
    minuteSelect.innerHTML = '<option value="" disabled>นาที</option>';
    for (let m = 0; m < 60; m++) {
        const val = String(m).padStart(2, '0');
        const opt = document.createElement('option');
        opt.value = val;
        opt.textContent = val;
        minuteSelect.appendChild(opt);
    }
}

function setDefaultDateTime() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');

    const dateInput = document.getElementById('input-date');
    const hourSelect = document.getElementById('input-hour');
    const minuteSelect = document.getElementById('input-minute');

    if (dateInput) dateInput.value = `${year}-${month}-${day}`;
    if (hourSelect) hourSelect.value = hours;
    if (minuteSelect) minuteSelect.value = minutes;
}

function getSelectedDateTime() {
    const dateInput = document.getElementById('input-date');
    const hourSelect = document.getElementById('input-hour');
    const minuteSelect = document.getElementById('input-minute');

    if (!dateInput.value || !hourSelect.value || !minuteSelect.value) return null;

    const [year, month, day] = dateInput.value.split('-').map(Number);
    const hours = parseInt(hourSelect.value);
    const minutes = parseInt(minuteSelect.value);

    const date = new Date(year, month - 1, day, hours, minutes);

    const dateStr = date.toLocaleDateString('th-TH', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
    });
    const timeStr = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')} น.`;

    return `${dateStr} ${timeStr}`;
}

// ============================
// Student Count Selection
// ============================
function selectStudentCount(count) {
    state.studentCount = count;

    document.querySelectorAll('.student-pill').forEach(btn => {
        btn.classList.toggle('active', parseInt(btn.dataset.value) === count);
    });

    generateStudentReports();
    checkShowSubmit();
}

// ============================
// Teaching Hours Selection
// ============================
function selectHours(hours) {
    state.teachingHours = hours;

    document.querySelectorAll('.hour-pill').forEach(btn => {
        btn.classList.toggle('active', parseFloat(btn.dataset.value) === hours);
    });

    recalculateFees();
    checkShowSubmit();
}

// ============================
// Fee Calculation
// ============================
function calculateFee(studentIndex, hours) {
    // studentIndex is 0-based
    if (state.mode === 'online') {
        // First student: 125 baht/hr, additional: 25 baht/person/hr
        if (studentIndex === 0) return 125 * hours;
        return 25 * hours;
    } else {
        // First student: 150 baht/hr, additional: 50 baht/person/hr
        if (studentIndex === 0) return 150 * hours;
        return 50 * hours;
    }
}

function recalculateFees() {
    const hours = state.teachingHours;
    if (!hours || !state.studentCount) return;

    let totalFee = 0;
    for (let i = 0; i < state.studentCount; i++) {
        const fee = calculateFee(i, hours);
        totalFee += fee;
        const feeEl = document.getElementById(`fee-display-${i}`);
        if (feeEl) {
            feeEl.innerHTML = `<i class="fas fa-coins"></i> ${fee.toLocaleString()} บาท`;
        }
    }

    const feeSummary = document.getElementById('fee-summary');
    feeSummary.style.display = 'flex';
    document.getElementById('fee-total').textContent = `${totalFee.toLocaleString()} บาท`;
}

// ============================
// Student Reports
// ============================
function generateStudentReports() {
    const container = document.getElementById('student-reports-container');
    container.innerHTML = '';

    if (!state.studentCount) return;

    document.getElementById('section-reports').style.display = 'block';

    for (let i = 0; i < state.studentCount; i++) {
        const card = document.createElement('div');
        card.className = 'student-report-card';
        card.style.animationDelay = `${i * 0.1}s`;

        card.innerHTML = `
            <div class="student-card-header">
                <div class="student-number">${i + 1}</div>
                <span>นักเรียนคนที่ ${i + 1}</span>
            </div>
            <div class="student-fields">
                <div class="field-group">
                    <label class="field-label">ช่วงชั้น</label>
                    <div class="select-mini-wrapper">
                        <select id="grade-${i}" onchange="onGradeChange(${i})" required>
                            <option value="">-- เลือก --</option>
                            ${state.gradeList.map(g => `<option value="${g}">${g}</option>`).join('')}
                        </select>
                        <div class="select-arrow-mini"><i class="fas fa-chevron-down"></i></div>
                    </div>
                </div>
                <div class="field-group">
                    <label class="field-label">ชื่อนักเรียน</label>
                    <div class="select-mini-wrapper">
                        <select id="student-name-${i}" required disabled>
                            <option value="">-- เลือกช่วงชั้นก่อน --</option>
                        </select>
                        <div class="select-arrow-mini"><i class="fas fa-chevron-down"></i></div>
                    </div>
                </div>
                <div class="field-group">
                    <label class="field-label">วิชา</label>
                    <div class="select-mini-wrapper">
                        <select id="subject-${i}" required>
                            <option value="">-- เลือกวิชา --</option>
                            ${state.subjectList.map(s => `<option value="${s}">${s}</option>`).join('')}
                        </select>
                        <div class="select-arrow-mini"><i class="fas fa-chevron-down"></i></div>
                    </div>
                </div>
                <div class="field-group full-width">
                    <label class="field-label">รายงานผลการเรียน</label>
                    <textarea id="report-${i}" placeholder="กรอกรายงานผลการเรียน..." rows="2"></textarea>
                </div>
                <div class="field-group full-width">
                    <label class="field-label">ค่าสอน</label>
                    <div class="fee-display" id="fee-display-${i}">
                        <i class="fas fa-coins"></i> ${state.teachingHours ? calculateFee(i, state.teachingHours).toLocaleString() + ' บาท' : '-- เลือกชั่วโมงก่อน --'}
                    </div>
                </div>
            </div>
        `;
        container.appendChild(card);
    }

    recalculateFees();
}

function onGradeChange(index) {
    const gradeSelect = document.getElementById(`grade-${index}`);
    const nameSelect = document.getElementById(`student-name-${index}`);
    const selectedGrade = gradeSelect.value;

    nameSelect.innerHTML = '';
    nameSelect.disabled = true;

    if (!selectedGrade) {
        nameSelect.innerHTML = '<option value="">-- เลือกช่วงชั้นก่อน --</option>';
        return;
    }

    // Filter students by grade
    const students = state.studentData.filter(s => s.grade === selectedGrade);

    if (students.length === 0) {
        nameSelect.innerHTML = '<option value="">-- ไม่พบนักเรียน --</option>';
        return;
    }

    nameSelect.innerHTML = '<option value="">-- เลือกนักเรียน --</option>';
    students.forEach(s => {
        const opt = document.createElement('option');
        opt.value = s.name;
        opt.textContent = s.name;
        nameSelect.appendChild(opt);
    });
    nameSelect.disabled = false;
}

// ============================
// Show/Hide Submit
// ============================
function checkShowSubmit() {
    const show = state.studentCount > 0 && state.teachingHours > 0;
    const submitArea = document.getElementById('submit-area');
    submitArea.style.display = show ? 'block' : 'none';
    if (show) {
        submitArea.style.animation = 'none';
        submitArea.offsetHeight; // reflow
        submitArea.style.animation = 'sectionAppear 0.5s ease forwards';
    }
}

// ============================
// Form Submission
// ============================
async function submitForm() {
    // Validate
    const teacher = document.getElementById('teacher-select').value;
    if (!teacher) {
        Swal.fire({
            icon: 'warning',
            title: 'กรุณาเลือกครูผู้สอน',
            background: '#121830',
            color: '#f0f0f5',
        });
        return;
    }

    // Validate datetime
    const dateTimeStr = getSelectedDateTime();
    if (!dateTimeStr) {
        Swal.fire({
            icon: 'warning',
            title: 'กรุณาเลือกวันที่และเวลา',
            background: '#121830',
            color: '#f0f0f5',
        });
        return;
    }

    if (!state.studentCount) {
        Swal.fire({
            icon: 'warning',
            title: 'กรุณาเลือกจำนวนนักเรียน',
            background: '#121830',
            color: '#f0f0f5',
        });
        return;
    }

    if (!state.teachingHours) {
        Swal.fire({
            icon: 'warning',
            title: 'กรุณาเลือกจำนวนชั่วโมงการสอน',
            background: '#121830',
            color: '#f0f0f5',
        });
        return;
    }

    // Collect student data
    const students = [];
    for (let i = 0; i < state.studentCount; i++) {
        const grade = document.getElementById(`grade-${i}`).value;
        const name = document.getElementById(`student-name-${i}`).value;
        const subject = document.getElementById(`subject-${i}`).value;
        const report = document.getElementById(`report-${i}`).value;
        const fee = calculateFee(i, state.teachingHours);

        if (!grade || !name || !subject) {
            Swal.fire({
                icon: 'warning',
                title: `กรุณากรอกข้อมูลนักเรียนคนที่ ${i + 1} ให้ครบ`,
                text: 'กรุณาเลือกช่วงชั้น ชื่อนักเรียน และวิชา',
                background: '#121830',
                color: '#f0f0f5',
            });
            return;
        }

        students.push({ grade, name, subject, report, fee });
    }

    // Total fee
    let totalFee = 0;
    students.forEach(s => totalFee += s.fee);

    // Prepare payload
    const payload = {
        mode: state.mode === 'online' ? 'Online' : 'Onsite',
        teacher: teacher,
        datetime: dateTimeStr,
        studentCount: state.studentCount,
        teachingHours: state.teachingHours,
        totalFee: totalFee,
        students: students,
    };

    // Show loading
    Swal.fire({
        title: 'กำลังบันทึกข้อมูล...',
        html: '<div style="margin-top:10px;color:#9ca3af;">กรุณารอสักครู่</div>',
        allowOutsideClick: false,
        allowEscapeKey: false,
        showConfirmButton: false,
        background: '#121830',
        color: '#f0f0f5',
        didOpen: () => {
            Swal.showLoading();
        },
    });

    try {
        // Send to Apps Script via hidden form + iframe (bypasses CORS)
        const scriptUrl = APPS_SCRIPT_URLS[state.mode];
        await submitToAppsScript(scriptUrl, payload);

        Swal.fire({
            icon: 'success',
            title: 'บันทึกข้อมูลสำเร็จ! 🎉',
            html: `
                <div style="text-align:left; margin-top:12px; font-size:0.9rem;">
                    <p style="margin-bottom:8px;"><strong>ครูผู้สอน:</strong> ${teacher}</p>
                    <p style="margin-bottom:8px;"><strong>วันที่เวลา:</strong> ${dateTimeStr}</p>
                    <p style="margin-bottom:8px;"><strong>จำนวนนักเรียน:</strong> ${state.studentCount} คน</p>
                    <p style="margin-bottom:8px;"><strong>ชั่วโมงการสอน:</strong> ${state.teachingHours} ชม.</p>
                    <p><strong>ค่าสอนรวม:</strong> <span style="color:#ffc107;font-weight:700;">${totalFee.toLocaleString()} บาท</span></p>
                </div>
            `,
            confirmButtonText: 'ตกลง',
            background: '#121830',
            color: '#f0f0f5',
        }).then(() => {
            resetForm();
        });
    } catch (err) {
        console.error('Submit error:', err);
        Swal.fire({
            icon: 'error',
            title: 'เกิดข้อผิดพลาด',
            text: 'ไม่สามารถบันทึกข้อมูลได้ กรุณาลองใหม่อีกครั้ง',
            confirmButtonText: 'ตกลง',
            background: '#121830',
            color: '#f0f0f5',
        });
    }
}

// ============================
// Submit via POST with no-cors (Best for Apps Script)
// ============================
function submitToAppsScript(url, payload) {
    return new Promise((resolve, reject) => {
        // We use fetch with method POST and mode 'no-cors'
        // This avoids all CORS issues when communicating with Google Apps Script.
        // Note: In no-cors mode, we cannot read the response, so we assume success if the request completes.
        fetch(url, {
            method: 'POST',
            mode: 'no-cors',
            headers: {
                'Content-Type': 'text/plain;charset=utf-8', // Using text/plain avoids CORS preflight
            },
            body: JSON.stringify(payload)
        })
        .then(() => {
            // Wait a short moment to ensure App Script processed it
            setTimeout(() => {
                resolve();
            }, 500);
        })
        .catch(error => {
            console.error('Fetch error:', error);
            reject(new Error('Network error or request failed'));
        });
    });
}

// ============================
// Loading Overlay
// ============================
function showLoadingOverlay() {
    const overlay = document.createElement('div');
    overlay.className = 'loading-overlay';
    overlay.innerHTML = '<div class="loading-spinner"></div>';
    document.body.appendChild(overlay);
    return overlay;
}

function hideLoadingOverlay(el) {
    if (el && el.parentNode) {
        el.style.opacity = '0';
        setTimeout(() => el.remove(), 300);
    }
}

// ============================
// Attendance Check Page (Onsite & Online)
// ============================
const attState = {
    onsiteStudents: [],
    onlineStudents: [],
    subjectList: [],
};

const ATTENDANCE_SHEETS = {
    onsite: '1oiCkjgoCWfErg1aC75H9Jf-5N-xdOTQJRyNHKj5AntU',
    online: '1ajAFeQL65-7MmwqFLLBmKVfvtalqMCA03pUrfQlRxWc',
};

const STUDENT_SHEETS = {
    onsite: '1NWFP_6sKHxi3CPs_HnZMAD02csDktvkyfucfAXkaY88',
    online: '127AFuuwTguTzamnPhbJceYBBaibV9LmY6R3v2542-pU',
};

async function openAttendancePage(mode) {
    // mode = 'onsite' or 'online'
    document.getElementById('landing-page').classList.remove('active');

    const pageId = mode === 'online' ? 'attendance-online-page' : 'attendance-page';
    setTimeout(() => {
        document.getElementById(pageId).classList.add('active');
    }, 100);

    // Set default month range to current month
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const defaultMonth = `${year}-${month}`;

    if (mode === 'onsite') {
        const startEl = document.getElementById('att-month-start');
        const endEl = document.getElementById('att-month-end');
        if (startEl) startEl.value = defaultMonth;
        if (endEl) endEl.value = defaultMonth;
    } else {
        const startEl = document.getElementById('att-ol-month-start');
        const endEl = document.getElementById('att-ol-month-end');
        if (startEl) startEl.value = defaultMonth;
        if (endEl) endEl.value = defaultMonth;
    }

    // Load data
    const loadingEl = showLoadingOverlay();
    if (mode === 'onsite') {
        await Promise.all([loadAttOnsiteStudents(), loadAttSubjectsForDropdown('att-subject')]);
    } else {
        await Promise.all([loadAttOnlineStudents(), loadAttSubjectsForDropdown('att-ol-subject')]);
    }
    hideLoadingOverlay(loadingEl);
}

function goBackFromAttendance() {
    document.getElementById('attendance-page').classList.remove('active');
    document.getElementById('attendance-online-page').classList.remove('active');
    setTimeout(() => {
        document.getElementById('landing-page').classList.add('active');
    }, 100);

    // Reset onsite
    const attGrade = document.getElementById('att-grade');
    if (attGrade) attGrade.value = '';
    const attStudent = document.getElementById('att-student');
    if (attStudent) { attStudent.innerHTML = '<option value="">-- เลือกช่วงชั้นก่อน --</option>'; attStudent.disabled = true; }
    const attSubject = document.getElementById('att-subject');
    if (attSubject) attSubject.value = '';
    const attResults = document.getElementById('section-attendance-results');
    if (attResults) attResults.style.display = 'none';

    // Reset online
    const olGrade = document.getElementById('att-ol-grade');
    if (olGrade) olGrade.value = '';
    const olStudent = document.getElementById('att-ol-student');
    if (olStudent) { olStudent.innerHTML = '<option value="">-- เลือกช่วงชั้นก่อน --</option>'; olStudent.disabled = true; }
    const olSubject = document.getElementById('att-ol-subject');
    if (olSubject) olSubject.value = '';
    const olResults = document.getElementById('section-att-online-results');
    if (olResults) olResults.style.display = 'none';
}

// --- Data Loaders ---
async function loadAttOnsiteStudents() {
    try {
        const data = await fetchSheetData(STUDENT_SHEETS.onsite);
        attState.onsiteStudents = data.rows
            .filter(r => r.length >= 2 && String(r[0]).trim() !== 'ชั้นเรียน' && String(r[0]).trim() !== '')
            .map(r => ({ grade: String(r[0]).trim(), name: String(r[1]).trim() }));
        console.log(`Attendance: Loaded ${attState.onsiteStudents.length} onsite students`);
    } catch (err) {
        console.error('Error loading onsite students:', err);
    }
}

async function loadAttOnlineStudents() {
    try {
        const data = await fetchSheetData(STUDENT_SHEETS.online);
        attState.onlineStudents = data.rows
            .filter(r => r.length >= 2 && String(r[0]).trim() !== 'ชั้นเรียน' && String(r[0]).trim() !== '')
            .map(r => ({ grade: String(r[0]).trim(), name: String(r[1]).trim() }));
        console.log(`Attendance: Loaded ${attState.onlineStudents.length} online students`);
    } catch (err) {
        console.error('Error loading online students:', err);
    }
}

async function loadAttSubjectsForDropdown(selectId) {
    try {
        if (attState.subjectList.length === 0) {
            const data = await fetchSheetData(SHEETS.subjects);
            attState.subjectList = data.rows
                .map(r => String(r[0]).trim())
                .filter(name => name && name !== 'วิชา' && name.length > 0);
        }
        const subjectSel = document.getElementById(selectId);
        if (subjectSel) {
            subjectSel.innerHTML = '<option value="">-- ทุกวิชา --</option>';
            attState.subjectList.forEach(s => {
                const opt = document.createElement('option');
                opt.value = s;
                opt.textContent = s;
                subjectSel.appendChild(opt);
            });
        }
        console.log(`Attendance: Loaded ${attState.subjectList.length} subjects for ${selectId}`);
    } catch (err) {
        console.error('Error loading subjects:', err);
    }
}

// --- Grade Change Handlers ---
function onAttGradeChange() {
    populateStudentDropdown('att-grade', 'att-student', attState.onsiteStudents);
}

function onAttOlGradeChange() {
    populateStudentDropdown('att-ol-grade', 'att-ol-student', attState.onlineStudents);
}

function populateStudentDropdown(gradeSelectId, studentSelectId, studentData) {
    const gradeSelect = document.getElementById(gradeSelectId);
    const studentSelect = document.getElementById(studentSelectId);
    const selectedGrade = gradeSelect.value;

    studentSelect.innerHTML = '';
    studentSelect.disabled = true;

    if (!selectedGrade) {
        studentSelect.innerHTML = '<option value="">-- เลือกช่วงชั้นก่อน --</option>';
        return;
    }

    const students = studentData.filter(s => s.grade === selectedGrade);

    if (students.length === 0) {
        studentSelect.innerHTML = '<option value="">-- ไม่พบนักเรียน --</option>';
        return;
    }

    studentSelect.innerHTML = '<option value="">-- เลือกนักเรียน --</option>';
    students.forEach(s => {
        const opt = document.createElement('option');
        opt.value = s.name;
        opt.textContent = s.name;
        studentSelect.appendChild(opt);
    });
    studentSelect.disabled = false;
}

// --- Thai Date Parser ---
const THAI_MONTHS = {
    'มกราคม': 1, 'กุมภาพันธ์': 2, 'มีนาคม': 3, 'เมษายน': 4,
    'พฤษภาคม': 5, 'มิถุนายน': 6, 'กรกฎาคม': 7, 'สิงหาคม': 8,
    'กันยายน': 9, 'ตุลาคม': 10, 'พฤศจิกายน': 11, 'ธันวาคม': 12
};

function parseThaiDate(dateStr) {
    if (!dateStr) return null;
    const str = String(dateStr).trim();
    const parts = str.match(/(\d+)\s+(\S+)\s+(\d+)/);
    if (!parts) return null;
    const day = parseInt(parts[1]);
    const monthName = parts[2];
    const thaiYear = parseInt(parts[3]);
    const month = THAI_MONTHS[monthName];
    if (!month) return null;
    const year = thaiYear - 543;
    return { year, month, day };
}

function isInMonthRange(parsed, startYear, startMonth, endYear, endMonth) {
    if (!parsed) return false;
    const parsedVal = parsed.year * 12 + parsed.month;
    const startVal = startYear * 12 + startMonth;
    const endVal = endYear * 12 + endMonth;
    return parsedVal >= startVal && parsedVal <= endVal;
}

// --- Search Onsite ---
async function searchAttendance() {
    const grade = document.getElementById('att-grade').value;
    const student = document.getElementById('att-student').value;
    const monthStart = document.getElementById('att-month-start').value;
    const monthEnd = document.getElementById('att-month-end').value;
    const subject = document.getElementById('att-subject').value;

    if (!grade || !student) {
        Swal.fire({ icon: 'warning', title: 'กรุณาเลือกช่วงชั้นและชื่อนักเรียน', background: '#121830', color: '#f0f0f5' });
        return;
    }
    if (!monthStart || !monthEnd) {
        Swal.fire({ icon: 'warning', title: 'กรุณาเลือกเดือนเริ่มต้นและสิ้นสุด', background: '#121830', color: '#f0f0f5' });
        return;
    }

    const [startYear, startMonth] = monthStart.split('-').map(Number);
    const [endYear, endMonth] = monthEnd.split('-').map(Number);

    if (startYear * 12 + startMonth > endYear * 12 + endMonth) {
        Swal.fire({ icon: 'warning', title: 'เดือนเริ่มต้นต้องน้อยกว่าหรือเท่ากับเดือนสิ้นสุด', background: '#121830', color: '#f0f0f5' });
        return;
    }

    const loadingEl = showLoadingOverlay();
    try {
        const data = await fetchSheetData(ATTENDANCE_SHEETS.onsite);
        const results = data.rows.filter(row => {
            const rowStudentName = String(row[7] || '').trim();
            const rowSubject = String(row[5] || '').trim();
            if (rowStudentName !== student) return false;
            const parsed = parseThaiDate(String(row[2] || '').trim());
            if (!isInMonthRange(parsed, startYear, startMonth, endYear, endMonth)) return false;
            if (subject && rowSubject !== subject) return false;
            return true;
        });
        hideLoadingOverlay(loadingEl);
        displayResults(results, 'section-attendance-results', 'results-table', 'results-tbody', 'no-results', 'result-count');
    } catch (err) {
        hideLoadingOverlay(loadingEl);
        console.error('Error searching onsite attendance:', err);
        Swal.fire({ icon: 'error', title: 'เกิดข้อผิดพลาด', text: 'ไม่สามารถโหลดข้อมูลได้ กรุณาลองใหม่', background: '#121830', color: '#f0f0f5' });
    }
}

// --- Search Online ---
async function searchAttendanceOnline() {
    const grade = document.getElementById('att-ol-grade').value;
    const student = document.getElementById('att-ol-student').value;
    const monthStart = document.getElementById('att-ol-month-start').value;
    const monthEnd = document.getElementById('att-ol-month-end').value;
    const subject = document.getElementById('att-ol-subject').value;

    if (!grade || !student) {
        Swal.fire({ icon: 'warning', title: 'กรุณาเลือกช่วงชั้นและชื่อนักเรียน', background: '#121830', color: '#f0f0f5' });
        return;
    }
    if (!monthStart || !monthEnd) {
        Swal.fire({ icon: 'warning', title: 'กรุณาเลือกเดือนเริ่มต้นและสิ้นสุด', background: '#121830', color: '#f0f0f5' });
        return;
    }

    const [startYear, startMonth] = monthStart.split('-').map(Number);
    const [endYear, endMonth] = monthEnd.split('-').map(Number);

    if (startYear * 12 + startMonth > endYear * 12 + endMonth) {
        Swal.fire({ icon: 'warning', title: 'เดือนเริ่มต้นต้องน้อยกว่าหรือเท่ากับเดือนสิ้นสุด', background: '#121830', color: '#f0f0f5' });
        return;
    }

    const loadingEl = showLoadingOverlay();
    try {
        const data = await fetchSheetData(ATTENDANCE_SHEETS.online);
        const results = data.rows.filter(row => {
            const rowStudentName = String(row[7] || '').trim();
            const rowSubject = String(row[5] || '').trim();
            if (rowStudentName !== student) return false;
            const parsed = parseThaiDate(String(row[2] || '').trim());
            if (!isInMonthRange(parsed, startYear, startMonth, endYear, endMonth)) return false;
            if (subject && rowSubject !== subject) return false;
            return true;
        });
        hideLoadingOverlay(loadingEl);
        displayResults(results, 'section-att-online-results', 'results-table-online', 'results-tbody-online', 'no-results-online', 'result-count-online');
    } catch (err) {
        hideLoadingOverlay(loadingEl);
        console.error('Error searching online attendance:', err);
        Swal.fire({ icon: 'error', title: 'เกิดข้อผิดพลาด', text: 'ไม่สามารถโหลดข้อมูลได้ กรุณาลองใหม่', background: '#121830', color: '#f0f0f5' });
    }
}

// --- Shared Display ---
function displayResults(results, sectionId, tableId, tbodyId, noResultsId, countId) {
    const resultsSection = document.getElementById(sectionId);
    const tbody = document.getElementById(tbodyId);
    const noResults = document.getElementById(noResultsId);
    const resultCount = document.getElementById(countId);
    const table = document.getElementById(tableId);

    resultsSection.style.display = 'block';
    resultsSection.style.animation = 'none';
    resultsSection.offsetHeight;
    resultsSection.style.animation = 'sectionAppear 0.5s ease forwards';

    if (results.length === 0) {
        table.style.display = 'none';
        noResults.style.display = 'flex';
        resultCount.textContent = '(0 รายการ)';
        return;
    }

    table.style.display = 'table';
    noResults.style.display = 'none';
    resultCount.textContent = `(${results.length} รายการ)`;

    tbody.innerHTML = '';
    results.forEach((row, index) => {
        const tr = document.createElement('tr');
        tr.style.animationDelay = `${index * 0.05}s`;
        tr.className = 'result-row';
        tr.innerHTML = `
            <td>${String(row[1] || '').trim()}</td>
            <td>${String(row[2] || '').trim()}</td>
            <td>${String(row[4] || '').trim()}</td>
            <td>${String(row[5] || '').trim()}</td>
            <td>${String(row[6] || '').trim()}</td>
            <td>${String(row[7] || '').trim()}</td>
        `;
        tbody.appendChild(tr);
    });
}


// ============================
// Login
// ============================
const APP_PASSWORD = 'Tutorpoil#168';

function checkPassword() {
    const input = document.getElementById('login-password').value;
    if (input === APP_PASSWORD) {
        localStorage.setItem('tutorpoil_auth', 'true');
        document.getElementById('login-page').classList.remove('active');
        setTimeout(() => {
            document.getElementById('landing-page').classList.add('active');
        }, 100);
    } else {
        Swal.fire({
            icon: 'error',
            title: 'รหัสผ่านไม่ถูกต้อง',
            background: '#121830',
            color: '#f0f0f5',
            confirmButtonColor: '#f39c12'
        });
        document.getElementById('login-password').value = '';
    }
}

// ============================
// Init
// ============================
document.addEventListener('DOMContentLoaded', () => {
    // Check if already authenticated
    if (localStorage.getItem('tutorpoil_auth') === 'true') {
        document.getElementById('login-page').classList.remove('active');
        document.getElementById('landing-page').classList.add('active');
    }

    populateTimeSelects();
    setDefaultDateTime();

    // Make clicking on the date container open the native date picker
    const datePart = document.querySelector('.date-part');
    const dateInput = document.getElementById('input-date');

    if (datePart && dateInput) {
        datePart.addEventListener('click', (e) => {
            if (e.target !== dateInput) {
                dateInput.focus();
                if (dateInput.showPicker) {
                    try { dateInput.showPicker(); } catch (err) {}
                }
            }
        });
    }
});
