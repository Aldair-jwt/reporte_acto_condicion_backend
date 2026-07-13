-- Script de creacion de base de datos para el sistema de
-- Reporte de Acto y Condicion Insegura.
-- Ejecutar con un usuario que tenga permisos de CREATE DATABASE
-- (por ejemplo sa) usando sqlcmd, Azure Data Studio o SSMS.

IF NOT EXISTS (SELECT name FROM sys.databases WHERE name = N'ReporteActoCondicion')
BEGIN
    CREATE DATABASE ReporteActoCondicion;
END
GO

USE ReporteActoCondicion;
GO

IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = N'Reports')
BEGIN
    CREATE TABLE dbo.Reports (
        Id                 INT IDENTITY(1,1) PRIMARY KEY,

        -- 1. Datos del que reporta
        ReporterName       NVARCHAR(200)   NOT NULL,
        ReporterDni        NVARCHAR(20)    NULL,
        ReporterArea       NVARCHAR(200)   NOT NULL,
        ReporterPosition   NVARCHAR(200)   NOT NULL,

        -- 2. Tipo de reporte
        ReportType         NVARCHAR(50)    NOT NULL, -- 'Acto Inseguro' | 'Condicion Insegura'

        -- 3. Lugar de ocurrencia
        Location           NVARCHAR(MAX)   NOT NULL,

        -- 4. Descripcion del hallazgo
        Description        NVARCHAR(MAX)   NOT NULL,

        -- 5. Riesgo potencial (lista guardada como JSON, ej: ["Caida de altura","Incendio"])
        Risks              NVARCHAR(MAX)   NOT NULL,
        RiskOther          NVARCHAR(300)   NULL,

        -- 6. Accion correctiva inmediata realizada
        CorrectiveAction   NVARCHAR(MAX)   NOT NULL,

        -- 7. Responsable de la correccion (lo completa SSOMA desde el panel de supervisor,
        -- no el trabajador que reporta)
        ResponsibleName    NVARCHAR(200)   NULL,
        ResponsibleDni     NVARCHAR(20)    NULL,
        ResponsibleArea    NVARCHAR(200)   NULL,
        CommitmentDate     DATE            NULL,

        -- Evidencia fotografica (opcional)
        PhotoPath          NVARCHAR(500)   NULL,

        -- 9. Estado de seguimiento
        Status             NVARCHAR(30)    NOT NULL DEFAULT ('Seguimiento'), -- 'Seguimiento' | 'Cerrada'

        CreatedAt          DATETIME2       NOT NULL DEFAULT (SYSUTCDATETIME()),
        UpdatedAt          DATETIME2       NOT NULL DEFAULT (SYSUTCDATETIME())
    );

    CREATE INDEX IX_Reports_Status ON dbo.Reports (Status);
    CREATE INDEX IX_Reports_CreatedAt ON dbo.Reports (CreatedAt DESC);
END
GO
