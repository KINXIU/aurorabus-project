--VPS/主機非臺灣環境時再使用
USE master;
GO

ALTER DATABASE AuroraBus
COLLATE Chinese_Taiwan_Stroke_CI_AS;
GO