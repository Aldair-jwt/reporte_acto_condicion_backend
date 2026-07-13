const path = require('path');
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const { sql, getPool } = require('../db');
const { requireSupervisor } = require('../middleware/auth');

const router = express.Router();

const REPORT_TYPES = ['Acto Inseguro', 'Condición Insegura'];
const STATUSES = ['Seguimiento', 'Cerrada'];
const DNI_REGEX = /^\d{8}$/;
const SEARCHABLE_COLUMNS = [
  'ReporterName', 'ReporterDni', 'ReporterArea', 'ReporterPosition',
  'ReportType', 'Location', 'Description', 'CorrectiveAction',
  'ResponsibleName', 'ResponsibleDni', 'ResponsibleArea', 'Status',
];
const UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads');

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${Date.now()}-${crypto.randomUUID()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 8 * 1024 * 1024 }, // 8 MB
  fileFilter: (req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/heic'];
    if (!allowed.includes(file.mimetype)) {
      return cb(new Error('Formato de imagen no soportado'));
    }
    cb(null, true);
  },
});

function parseRisks(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [String(raw)];
  } catch {
    return [String(raw)];
  }
}

// POST /api/reports  (publico, lo usa el trabajador)
router.post('/', upload.single('photo'), async (req, res) => {
  try {
    const body = req.body;
    const risks = parseRisks(body.risks);

    const required = ['reporterName', 'reporterDni', 'reporterArea', 'reporterPosition', 'reportType', 'location', 'description', 'correctiveAction'];
    for (const field of required) {
      if (!body[field] || !String(body[field]).trim()) {
        return res.status(400).json({ error: `El campo "${field}" es obligatorio.` });
      }
    }
    if (!REPORT_TYPES.includes(body.reportType)) {
      return res.status(400).json({ error: 'Tipo de reporte invalido.' });
    }
    if (!DNI_REGEX.test(body.reporterDni)) {
      return res.status(400).json({ error: 'El DNI debe tener 8 dígitos.' });
    }

    const photoPath = req.file ? `/uploads/${req.file.filename}` : null;

    const pool = await getPool();
    const request = pool.request();
    request.input('ReporterName', sql.NVarChar(200), body.reporterName);
    request.input('ReporterDni', sql.NVarChar(20), body.reporterDni);
    request.input('ReporterArea', sql.NVarChar(200), body.reporterArea);
    request.input('ReporterPosition', sql.NVarChar(200), body.reporterPosition);
    request.input('ReportType', sql.NVarChar(50), body.reportType);
    request.input('Location', sql.NVarChar(sql.MAX), body.location);
    request.input('Description', sql.NVarChar(sql.MAX), body.description);
    request.input('Risks', sql.NVarChar(sql.MAX), JSON.stringify(risks));
    request.input('RiskOther', sql.NVarChar(300), body.riskOther || null);
    request.input('CorrectiveAction', sql.NVarChar(sql.MAX), body.correctiveAction);
    request.input('PhotoPath', sql.NVarChar(500), photoPath);

    const result = await request.query(`
      INSERT INTO dbo.Reports
        (ReporterName, ReporterDni, ReporterArea, ReporterPosition, ReportType, Location, Description,
         Risks, RiskOther, CorrectiveAction, PhotoPath)
      OUTPUT INSERTED.Id
      VALUES
        (@ReporterName, @ReporterDni, @ReporterArea, @ReporterPosition, @ReportType, @Location, @Description,
         @Risks, @RiskOther, @CorrectiveAction, @PhotoPath)
    `);

    res.status(201).json({ ok: true, id: result.recordset[0].Id });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'No se pudo guardar el reporte.' });
  }
});

// GET /api/reports  (solo supervisor) - lista con filtros opcionales
router.get('/', requireSupervisor, async (req, res) => {
  try {
    const { status, reportType, from, to, search } = req.query;
    const pool = await getPool();
    const request = pool.request();

    const conditions = [];
    if (status && STATUSES.includes(status)) {
      request.input('Status', sql.NVarChar(30), status);
      conditions.push('Status = @Status');
    }
    if (reportType && REPORT_TYPES.includes(reportType)) {
      request.input('ReportType', sql.NVarChar(50), reportType);
      conditions.push('ReportType = @ReportType');
    }
    if (from) {
      request.input('From', sql.DateTime2, new Date(from));
      conditions.push('CreatedAt >= @From');
    }
    if (to) {
      request.input('To', sql.DateTime2, new Date(to));
      conditions.push('CreatedAt <= @To');
    }
    if (search && search.trim()) {
      request.input('Search', sql.NVarChar(250), `%${search.trim()}%`);
      conditions.push(`(${SEARCHABLE_COLUMNS.map((col) => `${col} LIKE @Search`).join(' OR ')})`);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await request.query(`
      SELECT * FROM dbo.Reports
      ${where}
      ORDER BY CreatedAt DESC
    `);

    res.json(result.recordset.map(mapReport));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'No se pudieron obtener los reportes.' });
  }
});

// GET /api/reports/:id (solo supervisor)
router.get('/:id', requireSupervisor, async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('Id', sql.Int, req.params.id)
      .query('SELECT * FROM dbo.Reports WHERE Id = @Id');

    if (!result.recordset.length) {
      return res.status(404).json({ error: 'Reporte no encontrado.' });
    }
    res.json(mapReport(result.recordset[0]));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'No se pudo obtener el reporte.' });
  }
});

// PATCH /api/reports/:id/status (solo supervisor)
router.patch('/:id/status', requireSupervisor, async (req, res) => {
  try {
    const { status } = req.body;
    if (!STATUSES.includes(status)) {
      return res.status(400).json({ error: 'Estado invalido.' });
    }
    const pool = await getPool();
    const result = await pool.request()
      .input('Id', sql.Int, req.params.id)
      .input('Status', sql.NVarChar(30), status)
      .query(`
        UPDATE dbo.Reports
        SET Status = @Status, UpdatedAt = SYSUTCDATETIME()
        OUTPUT INSERTED.*
        WHERE Id = @Id
      `);

    if (!result.recordset.length) {
      return res.status(404).json({ error: 'Reporte no encontrado.' });
    }
    res.json(mapReport(result.recordset[0]));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'No se pudo actualizar el estado.' });
  }
});

// PATCH /api/reports/:id/responsible (solo supervisor) - lo llena SSOMA, no el trabajador
router.patch('/:id/responsible', requireSupervisor, async (req, res) => {
  try {
    const { responsibleName, responsibleDni, responsibleArea, commitmentDate } = req.body;
    if (responsibleDni && !DNI_REGEX.test(responsibleDni)) {
      return res.status(400).json({ error: 'El DNI debe tener 8 dígitos.' });
    }
    const pool = await getPool();
    const result = await pool.request()
      .input('Id', sql.Int, req.params.id)
      .input('ResponsibleName', sql.NVarChar(200), responsibleName || null)
      .input('ResponsibleDni', sql.NVarChar(20), responsibleDni || null)
      .input('ResponsibleArea', sql.NVarChar(200), responsibleArea || null)
      .input('CommitmentDate', sql.Date, commitmentDate || null)
      .query(`
        UPDATE dbo.Reports
        SET ResponsibleName = @ResponsibleName,
            ResponsibleDni = @ResponsibleDni,
            ResponsibleArea = @ResponsibleArea,
            CommitmentDate = @CommitmentDate,
            UpdatedAt = SYSUTCDATETIME()
        OUTPUT INSERTED.*
        WHERE Id = @Id
      `);

    if (!result.recordset.length) {
      return res.status(404).json({ error: 'Reporte no encontrado.' });
    }
    res.json(mapReport(result.recordset[0]));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'No se pudo actualizar el responsable de la corrección.' });
  }
});

function mapReport(row) {
  return {
    id: row.Id,
    reporterName: row.ReporterName,
    reporterDni: row.ReporterDni,
    reporterArea: row.ReporterArea,
    reporterPosition: row.ReporterPosition,
    reportType: row.ReportType,
    location: row.Location,
    description: row.Description,
    risks: parseRisks(row.Risks),
    riskOther: row.RiskOther,
    correctiveAction: row.CorrectiveAction,
    responsibleName: row.ResponsibleName,
    responsibleDni: row.ResponsibleDni,
    responsibleArea: row.ResponsibleArea,
    commitmentDate: row.CommitmentDate,
    photoPath: row.PhotoPath,
    status: row.Status,
    createdAt: row.CreatedAt,
    updatedAt: row.UpdatedAt,
  };
}

module.exports = router;
