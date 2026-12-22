const API_BASE = '';

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });
  let data = null;
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await res.json();
  } else {
    data = await res.text();
  }
  if (!res.ok) {
    const msg =
      (data && data.detail && (data.detail.message || data.detail)) ||
      `請求失敗（HTTP ${res.status}）`;
    const err = new Error(typeof msg === 'string' ? msg : JSON.stringify(msg));
    err.status = res.status;
    err.payload = data;
    throw err;
  }
  return data;
}

export const api = {
  getMeta() {
    return request('/api/catalog/meta');
  },

  queryCourses(params = {}) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '' && v !== 'all') {
        qs.set(k, String(v));
      }
    });
    return request(`/api/catalog/courses?${qs.toString()}`);
  },

  getCourseDetail(courseId, college) {
    const encoded = courseId.split('/').map(encodeURIComponent).join('/');
    return request(`/api/catalog/courses/${encoded}?college=${encodeURIComponent(college)}`);
  },

  getWorkspace(studentId) {
    return request(`/api/student/${encodeURIComponent(studentId)}/workspace`);
  },

  enrollAdd(studentId, courseId) {
    return request('/api/enrollments/add', {
      method: 'POST',
      body: JSON.stringify({ student_id: studentId, course_id: courseId }),
    });
  },

  enrollDrop(studentId, courseId) {
    return request('/api/enrollments/drop', {
      method: 'POST',
      body: JSON.stringify({ student_id: studentId, course_id: courseId }),
    });
  },

  updatePrior(studentId, priorPayload) {
    return request(`/api/student/${encodeURIComponent(studentId)}/prior`, {
      method: 'PUT',
      body: JSON.stringify(priorPayload),
    });
  },

  updateGEReassignments(studentId, items) {
    return request(`/api/student/${encodeURIComponent(studentId)}/ge-reassignments`, {
      method: 'PUT',
      body: JSON.stringify({ items }),
    });
  },

  resetStudent(studentId) {
    return request(`/api/student/${encodeURIComponent(studentId)}/reset`, {
      method: 'POST',
    });
  },

  getMetrics() {
    return request('/api/architecture/metrics');
  },

  simulateBurst(requestsCount = 50, studentId = 'stu_med_01') {
    return request('/api/architecture/simulate-burst', {
      method: 'POST',
      body: JSON.stringify({ requests: requestsCount, student_id: studentId }),
    });
  },

  icsDownloadUrl(studentId, includeClasses = true, includeExams = true) {
    return `/api/export/ics?student_id=${encodeURIComponent(studentId)}&include_classes=${includeClasses}&include_exams=${includeExams}`;
  },
};
