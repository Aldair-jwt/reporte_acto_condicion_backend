-- Agrega el DNI del trabajador que reporta y el DNI del responsable de la
-- correccion. Seguro de correr varias veces (verifica si la columna ya existe).

USE ReporteActoCondicion;
GO

IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Reports') AND name = 'ReporterDni')
BEGIN
    ALTER TABLE dbo.Reports ADD ReporterDni NVARCHAR(20) NULL;
END
GO

IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Reports') AND name = 'ResponsibleDni')
BEGIN
    ALTER TABLE dbo.Reports ADD ResponsibleDni NVARCHAR(20) NULL;
END
GO
