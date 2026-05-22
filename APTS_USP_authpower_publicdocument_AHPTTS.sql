/* ==============================
   APTSauthpower
   ============================== */

CREATE OR ALTER PROCEDURE dbo.usp_APTSemployeepower
    @Action NVARCHAR(50),
    @EmployeeID VARCHAR(7) = NULL,
    @PowerCode VARCHAR(1) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @Action = N'getEmployees'
    BEGIN
        SELECT
            RTRIM(employeeID) AS id,
            RTRIM(employeename) AS [name],
            UPPER(RTRIM(employeepurview)) AS powerCode
        FROM dbo.[員工資料]
        ORDER BY employeeID;
        RETURN;
    END;

    IF @Action = N'updateEmployeePower'
    BEGIN
        UPDATE dbo.[員工資料]
        SET employeepurview = UPPER(LTRIM(RTRIM(@PowerCode)))
        WHERE RTRIM(employeeID) = RTRIM(@EmployeeID);

        SELECT @@ROWCOUNT AS affected;
        RETURN;
    END;

    RAISERROR(N'usp_APTSemployeepower 不支援的 Action', 16, 1);
END;
GO

CREATE OR ALTER PROCEDURE dbo.usp_APTSmemberpower
    @Action NVARCHAR(50),
    @MemberID VARCHAR(12) = NULL,
    @PowerCode VARCHAR(1) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @Action = N'getMembers'
    BEGIN
        SELECT
            RTRIM(memberID) AS id,
            RTRIM(membername) AS [name],
            UPPER(RTRIM(memberpurview)) AS powerCode
        FROM dbo.[會員資料]
        ORDER BY memberID;
        RETURN;
    END;

    IF @Action = N'updateMemberPower'
    BEGIN
        UPDATE dbo.[會員資料]
        SET memberpurview = UPPER(LTRIM(RTRIM(@PowerCode)))
        WHERE RTRIM(memberID) = RTRIM(@MemberID);

        SELECT @@ROWCOUNT AS affected;
        RETURN;
    END;

    RAISERROR(N'usp_APTSmemberpower 不支援的 Action', 16, 1);
END;
GO

/* ==============================
   APTSpublicdocument
   ============================== */

CREATE OR ALTER PROCEDURE dbo.usp_APTSABN
    @Action NVARCHAR(50),
    @Id INT = NULL,
    @Type NVARCHAR(100) = NULL,
    @Data NVARCHAR(500) = NULL,
    @Dataname NVARCHAR(255) = NULL,
    @NoticeDate DATE = NULL,
    @SortOrder INT = NULL,
    @ExcludeId INT = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @Action = N'list'
    BEGIN
        SELECT
            id,
            [type],
            [data],
            dataname,
            CONVERT(VARCHAR(10), [日期], 23) AS [date],
            sortOrder
        FROM dbo.[客運須知附件]
        ORDER BY
            CASE [type]
                WHEN N'運輸規範' THEN 1
                WHEN N'性騷擾防制' THEN 2
                ELSE 99
            END ASC,
            sortOrder ASC,
            id ASC;
        RETURN;
    END;

    IF @Action = N'triggerInfo'
    BEGIN
        SELECT tr.[name]
        FROM sys.triggers AS tr
        INNER JOIN sys.tables AS tb ON tr.parent_id = tb.object_id
        INNER JOIN sys.schemas AS sc ON tb.schema_id = sc.schema_id
        WHERE sc.[name] = N'dbo'
          AND tb.[name] = N'客運須知附件'
        ORDER BY tr.[name] ASC;
        RETURN;
    END;

    IF @Action = N'getById'
    BEGIN
        SELECT
            id,
            [type],
            [data],
            dataname,
            CONVERT(VARCHAR(10), [日期], 23) AS [date],
            sortOrder
        FROM dbo.[客運須知附件]
        WHERE id = @Id;
        RETURN;
    END;

    IF @Action = N'countByType'
    BEGIN
        SELECT COUNT(*) AS cnt
        FROM dbo.[客運須知附件]
        WHERE [type] = @Type
          AND (@ExcludeId IS NULL OR id <> @ExcludeId);
        RETURN;
    END;

    IF @Action = N'add'
    BEGIN
        BEGIN TRY
            BEGIN TRANSACTION;

            EXEC sys.sp_set_session_context
                @key = N'AuroraBusWriteScope',
                @value = N'USP',
                @read_only = 0;

            INSERT INTO dbo.[客運須知附件] ([type], [data], [dataname], [日期], [sortOrder])
            VALUES (@Type, @Data, @Dataname, @NoticeDate, @SortOrder);

            DECLARE @NewId INT = CONVERT(INT, SCOPE_IDENTITY());

            ;WITH src AS (
                SELECT
                    id,
                    CASE
                        WHEN id = @NewId THEN @SortOrder
                        WHEN sortOrder >= @SortOrder THEN sortOrder + 1
                        ELSE sortOrder
                    END AS sortKey,
                    CASE WHEN id = @NewId THEN 0 ELSE 1 END AS targetFirst,
                    sortOrder
                FROM dbo.[客運須知附件]
                WHERE [type] = @Type
            ),
            ranked AS (
                SELECT
                    id,
                    ROW_NUMBER() OVER (ORDER BY sortKey ASC, targetFirst ASC, sortOrder ASC, id ASC) AS rn
                FROM src
            )
            UPDATE n
            SET sortOrder = r.rn
            FROM dbo.[客運須知附件] AS n
            INNER JOIN ranked AS r ON r.id = n.id;

            COMMIT TRANSACTION;
            SELECT @NewId AS id;
            RETURN;
        END TRY
        BEGIN CATCH
            IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
            EXEC sys.sp_set_session_context @key = N'AuroraBusWriteScope', @value = NULL, @read_only = 0;
            THROW;
        END CATCH;
    END;

    IF @Action = N'update'
    BEGIN
        BEGIN TRY
            BEGIN TRANSACTION;

            DECLARE @OldType NVARCHAR(100);
            SELECT @OldType = [type]
            FROM dbo.[客運須知附件]
            WHERE id = @Id;

            IF @OldType IS NULL
            BEGIN
                RAISERROR(N'找不到要修改的客運須知附件資料', 16, 1);
            END;

            EXEC sys.sp_set_session_context
                @key = N'AuroraBusWriteScope',
                @value = N'USP',
                @read_only = 0;

            UPDATE dbo.[客運須知附件]
            SET [type] = @Type,
                [data] = @Data,
                dataname = @Dataname,
                [日期] = @NoticeDate,
                sortOrder = @SortOrder
            WHERE id = @Id;

            DECLARE @Affected INT = @@ROWCOUNT;

            IF @OldType <> @Type
            BEGIN
                ;WITH rankedOld AS (
                    SELECT
                        id,
                        ROW_NUMBER() OVER (ORDER BY sortOrder ASC, id ASC) AS rn
                    FROM dbo.[客運須知附件]
                    WHERE [type] = @OldType
                )
                UPDATE n
                SET sortOrder = r.rn
                FROM dbo.[客運須知附件] AS n
                INNER JOIN rankedOld AS r ON r.id = n.id;
            END;

            ;WITH src AS (
                SELECT
                    id,
                    CASE
                        WHEN id = @Id THEN @SortOrder
                        WHEN sortOrder >= @SortOrder THEN sortOrder + 1
                        ELSE sortOrder
                    END AS sortKey,
                    CASE WHEN id = @Id THEN 0 ELSE 1 END AS targetFirst,
                    sortOrder
                FROM dbo.[客運須知附件]
                WHERE [type] = @Type
            ),
            rankedNew AS (
                SELECT
                    id,
                    ROW_NUMBER() OVER (ORDER BY sortKey ASC, targetFirst ASC, sortOrder ASC, id ASC) AS rn
                FROM src
            )
            UPDATE n
            SET sortOrder = r.rn
            FROM dbo.[客運須知附件] AS n
            INNER JOIN rankedNew AS r ON r.id = n.id;

            COMMIT TRANSACTION;
            SELECT @Affected AS affected;
            RETURN;
        END TRY
        BEGIN CATCH
            IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
            EXEC sys.sp_set_session_context @key = N'AuroraBusWriteScope', @value = NULL, @read_only = 0;
            THROW;
        END CATCH;
    END;

    IF @Action = N'delete'
    BEGIN
        BEGIN TRY
            BEGIN TRANSACTION;

            DECLARE @DeleteType NVARCHAR(100);
            SELECT @DeleteType = [type]
            FROM dbo.[客運須知附件]
            WHERE id = @Id;

            IF @DeleteType IS NULL
            BEGIN
                RAISERROR(N'找不到要刪除的客運須知附件資料', 16, 1);
            END;

            EXEC sys.sp_set_session_context
                @key = N'AuroraBusWriteScope',
                @value = N'USP',
                @read_only = 0;

            DELETE FROM dbo.[客運須知附件]
            WHERE id = @Id;

            DECLARE @DeletedCount INT = @@ROWCOUNT;

            ;WITH ranked AS (
                SELECT
                    id,
                    ROW_NUMBER() OVER (ORDER BY sortOrder ASC, id ASC) AS rn
                FROM dbo.[客運須知附件]
                WHERE [type] = @DeleteType
            )
            UPDATE n
            SET sortOrder = r.rn
            FROM dbo.[客運須知附件] AS n
            INNER JOIN ranked AS r ON r.id = n.id;

            COMMIT TRANSACTION;
            SELECT @DeletedCount AS affected;
            RETURN;
        END TRY
        BEGIN CATCH
            IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
            EXEC sys.sp_set_session_context @key = N'AuroraBusWriteScope', @value = NULL, @read_only = 0;
            THROW;
        END CATCH;
    END;

    IF @Action = N'deleteAll'
    BEGIN
        BEGIN TRY
            BEGIN TRANSACTION;

            DECLARE @Deleted TABLE (
                id INT NOT NULL,
                [data] NVARCHAR(500) NOT NULL
            );

            INSERT INTO @Deleted (id, [data])
            SELECT id, [data]
            FROM dbo.[客運須知附件]
            ORDER BY id ASC;

            EXEC sys.sp_set_session_context
                @key = N'AuroraBusWriteScope',
                @value = N'USP',
                @read_only = 0;

            DELETE FROM dbo.[客運須知附件];

            COMMIT TRANSACTION;

            SELECT id, [data]
            FROM @Deleted
            ORDER BY id ASC;
            RETURN;
        END TRY
        BEGIN CATCH
            IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
            EXEC sys.sp_set_session_context @key = N'AuroraBusWriteScope', @value = NULL, @read_only = 0;
            THROW;
        END CATCH;
    END;

    RAISERROR(N'usp_APTSABN 不支援的 Action', 16, 1);
END;
GO

CREATE OR ALTER PROCEDURE dbo.usp_APTSscope
AS
BEGIN
    SET NOCOUNT ON;
    SELECT CAST(1 AS bit) AS ok, N'NO_DATABASE_SQL' AS code, N'APTSscope.php 僅處理檔案，沒有 SQL 可抽出。' AS [message];
END;
GO

CREATE OR ALTER PROCEDURE dbo.usp_APTSintroduction
AS
BEGIN
    SET NOCOUNT ON;
    SELECT CAST(1 AS bit) AS ok, N'NO_DATABASE_SQL' AS code, N'APTSintroduction.php 僅處理檔案，沒有 SQL 可抽出。' AS [message];
END;
GO

CREATE OR ALTER PROCEDURE dbo.usp_APTSticketfee
AS
BEGIN
    SET NOCOUNT ON;
    SELECT CAST(1 AS bit) AS ok, N'NO_DATABASE_SQL' AS code, N'APTSticketfee.php 僅處理檔案，沒有 SQL 可抽出。' AS [message];
END;
GO

/* ==============================
   APTSAHPTTS
   ============================== */

CREATE OR ALTER PROCEDURE dbo.usp_APTSAHPTTSterms
AS
BEGIN
    SET NOCOUNT ON;
    SELECT CAST(1 AS bit) AS ok, N'NO_DATABASE_SQL' AS code, N'APTSAHPTTSterms.php 僅處理檔案，沒有 SQL 可抽出。' AS [message];
END;
GO

CREATE OR ALTER PROCEDURE dbo.usp_APTSAHPTTSseatstate
    @Action NVARCHAR(50),
    @RouteID VARCHAR(50) = NULL,
    @RouteDirection VARCHAR(50) = NULL,
    @Date DATE = NULL,
    @Schedule TIME(7) = NULL,
    @SeatId INT = NULL,
    @NewSeatRemain INT = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @Action = N'getRoutes'
    BEGIN
        SELECT
            routeID,
            routename,
            routestart,
            routefinish,
            ISNULL(routestate, 'unknown') AS routestate,
            routearea,
            routestyle,
            feetickettype
        FROM dbo.[路線資料集]
        WHERE routeID IS NOT NULL
          AND LTRIM(RTRIM(routeID)) <> ''
          AND routearea = 'FB'
          AND routestyle = 'freeway'
          AND LOWER(ISNULL(feetickettype, '')) IN ('all', 'purchase tickets')
        ORDER BY routeID;
        RETURN;
    END;

    IF @Action = N'getRouteMeta'
    BEGIN
        SELECT TOP 1
            routeID,
            routename,
            routestart,
            routefinish,
            ISNULL(routestate, 'unknown') AS routestate,
            routearea,
            routestyle,
            feetickettype
        FROM dbo.[路線資料集]
        WHERE routeID = @RouteID
          AND routearea = 'FB'
          AND routestyle = 'freeway'
          AND LOWER(ISNULL(feetickettype, '')) IN ('all', 'purchase tickets');
        RETURN;
    END;

    IF @Action = N'getDirections'
    BEGIN
        SELECT routedirection
        FROM (
            SELECT 1 AS sortOrder, routefinish AS routedirection
            FROM dbo.[路線資料集]
            WHERE routeID = @RouteID
              AND routearea = 'FB'
              AND routestyle = 'freeway'
              AND LOWER(ISNULL(feetickettype, '')) IN ('all', 'purchase tickets')
              AND LTRIM(RTRIM(ISNULL(routefinish, ''))) <> ''
            UNION ALL
            SELECT 2 AS sortOrder, routestart AS routedirection
            FROM dbo.[路線資料集]
            WHERE routeID = @RouteID
              AND routearea = 'FB'
              AND routestyle = 'freeway'
              AND LOWER(ISNULL(feetickettype, '')) IN ('all', 'purchase tickets')
              AND LTRIM(RTRIM(ISNULL(routestart, ''))) <> ''
              AND ISNULL(routestart, '') <> ISNULL(routefinish, '')
        ) AS d
        ORDER BY sortOrder;
        RETURN;
    END;

    IF @Action = N'ensureSeatSchedules'
    BEGIN
        DECLARE @RouteStart VARCHAR(50);
        DECLARE @RouteFinish VARCHAR(50);
        DECLARE @Depday VARCHAR(10);
        DECLARE @CreatedCount INT = 0;

        SELECT TOP 1
            @RouteStart = routestart,
            @RouteFinish = routefinish
        FROM dbo.[路線資料集]
        WHERE routeID = @RouteID
          AND routearea = 'FB'
          AND routestyle = 'freeway'
          AND LOWER(ISNULL(feetickettype, '')) IN ('all', 'purchase tickets');

        IF @RouteStart IS NULL
        BEGIN
            SELECT CAST(0 AS bit) AS ok, N'僅可管理可訂票國道客運路線' AS [message], 400 AS [status], 0 AS createdCount;
            RETURN;
        END;

        IF @RouteDirection IS NULL OR (@RouteDirection <> @RouteStart AND @RouteDirection <> @RouteFinish)
        BEGIN
            SELECT CAST(0 AS bit) AS ok, N'方向不屬於此路線，請重新查詢' AS [message], 400 AS [status], 0 AS createdCount;
            RETURN;
        END;

        SELECT TOP 1 @Depday = depday
        FROM dbo.[年份日期表]
        WHERE [date] = CONVERT(date, @Date);

        IF ISNULL(@Depday, '') = ''
        BEGIN
            SET @Depday = CASE WHEN DATEPART(WEEKDAY, @Date) IN (1, 7) THEN 'holi' ELSE 'ord' END;
        END;

        IF EXISTS (
            SELECT 1
            FROM dbo.[訂單表]
            WHERE routeID = @RouteID
              AND routedirection = @RouteDirection
              AND traveldate = CONVERT(date, @Date)
              AND orderstate = 'paid'
            GROUP BY schedule
            HAVING SUM(ISNULL(fullticketvalue, 0) + ISNULL(halfticketvalue, 0)) > 30
        )
        BEGIN
            SELECT CAST(0 AS bit) AS ok, N'資料異常：已付款訂票數超過 30，請先檢查訂單資料' AS [message], 400 AS [status], 0 AS createdCount;
            RETURN;
        END;

        BEGIN TRY
            EXEC sys.sp_set_session_context @key = N'AuroraBusWriteScope', @value = N'USP', @read_only = 0;

            INSERT INTO dbo.[座位表]
            (
                routeID,
                routedirection,
                [date],
                schedule,
                seatlimit,
                seatordered,
                seatremain
            )
            SELECT
                @RouteID,
                @RouteDirection,
                CONVERT(date, @Date),
                t.schedule,
                30,
                ISNULL(o.paidOrderedCount, 0),
                30 - ISNULL(o.paidOrderedCount, 0)
            FROM dbo.[路線時刻表] AS t
            LEFT JOIN (
                SELECT
                    schedule,
                    SUM(ISNULL(fullticketvalue, 0) + ISNULL(halfticketvalue, 0)) AS paidOrderedCount
                FROM dbo.[訂單表]
                WHERE routeID = @RouteID
                  AND routedirection = @RouteDirection
                  AND traveldate = CONVERT(date, @Date)
                  AND orderstate = 'paid'
                GROUP BY schedule
            ) AS o ON o.schedule = t.schedule
            WHERE t.routeID = @RouteID
              AND t.depday = @Depday
              AND ISNULL(o.paidOrderedCount, 0) <= 30
              AND NOT EXISTS (
                  SELECT 1
                  FROM dbo.[座位表] AS x
                  WHERE x.routeID = @RouteID
                    AND x.routedirection = @RouteDirection
                    AND x.[date] = CONVERT(date, @Date)
                    AND x.schedule = t.schedule
              );

            SET @CreatedCount = @@ROWCOUNT;
            EXEC sys.sp_set_session_context @key = N'AuroraBusWriteScope', @value = NULL, @read_only = 0;

            SELECT CAST(1 AS bit) AS ok, N'座位資料已確認' AS [message], 200 AS [status], @CreatedCount AS createdCount;
            RETURN;
        END TRY
        BEGIN CATCH
            EXEC sys.sp_set_session_context @key = N'AuroraBusWriteScope', @value = NULL, @read_only = 0;
            THROW;
        END CATCH;
    END;

    IF @Action = N'getSeatSchedules'
    BEGIN
        SELECT
            s.id,
            s.routeID,
            ISNULL(r.routename, N'路線資料缺失') AS routename,
            ISNULL(r.routestate, 'unknown') AS routestate,
            ISNULL(r.routestyle, 'unknown') AS routestyle,
            s.routedirection,
            CONVERT(VARCHAR(10), s.[date], 23) AS [date],
            CONVERT(VARCHAR(8), s.schedule, 108) AS schedule,
            CAST(s.seatlimit AS int) AS seatlimit,
            ISNULL(o.paidOrderedCount, 0) AS paidOrderedCount,
            CAST(s.seatordered AS int) AS seatordered,
            CAST(s.seatremain AS int) AS seatremain,
            CAST(s.seatlimit AS int) - ISNULL(o.paidOrderedCount, 0) AS calculatedSeatRemain
        FROM dbo.[座位表] AS s
        LEFT JOIN dbo.[路線資料集] AS r
            ON r.routeID = s.routeID
        LEFT JOIN (
            SELECT
                routeID,
                routedirection,
                traveldate,
                schedule,
                SUM(ISNULL(fullticketvalue, 0) + ISNULL(halfticketvalue, 0)) AS paidOrderedCount
            FROM dbo.[訂單表]
            WHERE orderstate = 'paid'
            GROUP BY routeID, routedirection, traveldate, schedule
        ) AS o
            ON o.routeID = s.routeID
           AND o.routedirection = s.routedirection
           AND o.traveldate = s.[date]
           AND o.schedule = s.schedule
        WHERE s.routeID = @RouteID
          AND s.routedirection = @RouteDirection
          AND s.[date] = CONVERT(date, @Date)
        ORDER BY s.schedule;
        RETURN;
    END;

    IF @Action = N'updateSeatLimit'
    BEGIN
        DECLARE @SeatRouteID VARCHAR(50);
        DECLARE @SeatDirection VARCHAR(50);
        DECLARE @SeatDate DATE;
        DECLARE @SeatSchedule TIME(7);
        DECLARE @SqlEditable BIT;
        DECLARE @PaidOrderedCount INT;
        DECLARE @NewSeatLimit INT;

        SELECT TOP 1
            @SeatRouteID = routeID,
            @SeatDirection = routedirection,
            @SeatDate = [date],
            @SeatSchedule = schedule,
            @SqlEditable = CASE
                WHEN [date] BETWEEN DATEADD(day, 3, CONVERT(date, GETDATE()))
                                AND DATEADD(day, 33, CONVERT(date, GETDATE()))
                THEN 1 ELSE 0
            END
        FROM dbo.[座位表]
        WHERE id = @SeatId;

        IF @SeatRouteID IS NULL
        BEGIN
            SELECT CAST(0 AS bit) AS ok, N'目標座位資料不存在' AS [message], 404 AS [status];
            RETURN;
        END;

        IF NOT EXISTS (
            SELECT 1
            FROM dbo.[路線資料集]
            WHERE routeID = @RouteID
              AND routearea = 'FB'
              AND routestyle = 'freeway'
              AND LOWER(ISNULL(feetickettype, '')) IN ('all', 'purchase tickets')
              AND (@RouteDirection = routestart OR @RouteDirection = routefinish)
        )
        BEGIN
            SELECT CAST(0 AS bit) AS ok, N'僅可管理可訂票國道客運路線' AS [message], 400 AS [status];
            RETURN;
        END;

        IF @SeatRouteID <> @RouteID
           OR @SeatDirection <> @RouteDirection
           OR @SeatDate <> CONVERT(date, @Date)
           OR @SeatSchedule <> CONVERT(time, @Schedule)
        BEGIN
            SELECT CAST(0 AS bit) AS ok, N'座位資料已變更，請重新查詢後再試' AS [message], 409 AS [status];
            RETURN;
        END;

        IF @SqlEditable <> 1
        BEGIN
            SELECT CAST(0 AS bit) AS ok, N'僅可修改今天後第 3 天至第 33 天的座位資料' AS [message], 400 AS [status];
            RETURN;
        END;

        SELECT @PaidOrderedCount = ISNULL(SUM(ISNULL(fullticketvalue, 0) + ISNULL(halfticketvalue, 0)), 0)
        FROM dbo.[訂單表]
        WHERE routeID = @RouteID
          AND routedirection = @RouteDirection
          AND traveldate = CONVERT(date, @Date)
          AND schedule = CONVERT(time, @Schedule)
          AND orderstate = 'paid';

        IF @PaidOrderedCount > 30
        BEGIN
            SELECT CAST(0 AS bit) AS ok, N'資料異常：已付款訂票數超過 30，請先檢查訂單資料' AS [message], 400 AS [status];
            RETURN;
        END;

        IF @PaidOrderedCount + @NewSeatRemain > 30
        BEGIN
            SELECT CAST(0 AS bit) AS ok, N'已訂購加剩餘座位不可超過 30 人' AS [message], 400 AS [status];
            RETURN;
        END;

        SET @NewSeatLimit = @PaidOrderedCount + @NewSeatRemain;

        BEGIN TRY
            EXEC sys.sp_set_session_context @key = N'AuroraBusWriteScope', @value = N'USP', @read_only = 0;

            UPDATE dbo.[座位表]
            SET seatlimit = @NewSeatLimit,
                seatordered = @PaidOrderedCount,
                seatremain = @NewSeatRemain
            WHERE id = @SeatId
              AND routeID = @RouteID
              AND routedirection = @RouteDirection
              AND [date] = CONVERT(date, @Date)
              AND schedule = CONVERT(time, @Schedule)
              AND [date] BETWEEN DATEADD(day, 3, CONVERT(date, GETDATE()))
                              AND DATEADD(day, 33, CONVERT(date, GETDATE()));

            IF @@ROWCOUNT <> 1
            BEGIN
                EXEC sys.sp_set_session_context @key = N'AuroraBusWriteScope', @value = NULL, @read_only = 0;
                SELECT CAST(0 AS bit) AS ok, N'更新失敗，請重新查詢後再試' AS [message], 409 AS [status];
                RETURN;
            END;

            EXEC sys.sp_set_session_context @key = N'AuroraBusWriteScope', @value = NULL, @read_only = 0;

            SELECT
                CAST(1 AS bit) AS ok,
                N'座位資料已成功更新' AS [message],
                200 AS [status],
                @SeatId AS id,
                @NewSeatLimit AS seatlimit,
                @PaidOrderedCount AS seatordered,
                @NewSeatRemain AS seatremain,
                @PaidOrderedCount AS paidOrderedCount;
            RETURN;
        END TRY
        BEGIN CATCH
            EXEC sys.sp_set_session_context @key = N'AuroraBusWriteScope', @value = NULL, @read_only = 0;
            THROW;
        END CATCH;
    END;

    RAISERROR(N'usp_APTSAHPTTSseatstate 不支援的 Action', 16, 1);
END;
GO

CREATE OR ALTER PROCEDURE dbo.usp_APTSAHPTTBI
    @Action NVARCHAR(50),
    @Keyword NVARCHAR(100) = NULL,
    @Orderstate VARCHAR(50) = NULL,
    @SortBy VARCHAR(20) = NULL,
    @DateFrom DATE = NULL,
    @DateTo DATE = NULL,
    @OrderID VARCHAR(50) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SET @Keyword = LTRIM(RTRIM(ISNULL(@Keyword, N'')));
    SET @Orderstate = LTRIM(RTRIM(ISNULL(@Orderstate, '')));
    SET @SortBy = LTRIM(RTRIM(ISNULL(NULLIF(@SortBy, ''), 'orderID')));

    IF @Action = N'listOrders'
    BEGIN
        DECLARE @LikeKeyword NVARCHAR(110) = N'%' + @Keyword + N'%';

        SELECT TOP 300
            o.id,
            o.orderID,
            o.memberID,
            p.paymentID,
            CONVERT(VARCHAR(10), o.orderdate, 23) AS orderdate,
            CONVERT(VARCHAR(10), o.traveldate, 23) AS traveldate,
            CONVERT(VARCHAR(8), o.schedule, 108) AS schedule,
            o.routeID,
            ISNULL(r.routename, '') AS routename,
            o.routedirection,
            o.routestain,
            o.routestafinish,
            ISNULL(o.fullticketvalue, 0) AS fullticketvalue,
            ISNULL(o.halfticketvalue, 0) AS halfticketvalue,
            o.orderprice,
            ISNULL(o.orderstate, '') AS orderstate,
            ISNULL(p.paystate, o.paystate) AS paystate
        FROM dbo.[訂單表] AS o
        LEFT JOIN dbo.[付款資料表] AS p
            ON RTRIM(p.orderID) = RTRIM(o.orderID)
           AND RTRIM(p.memberID) = RTRIM(o.memberID)
        LEFT JOIN dbo.[路線資料集] AS r
            ON RTRIM(r.routeID) = RTRIM(o.routeID)
        WHERE o.orderstate IN ('notpaying', 'paid')
          AND (@Orderstate = '' OR o.orderstate = @Orderstate)
          AND (
              @Keyword = N''
              OR o.orderID LIKE @LikeKeyword
              OR ISNULL(p.paymentID, '') LIKE @LikeKeyword
              OR o.memberID LIKE @LikeKeyword
              OR o.routeID LIKE @LikeKeyword
              OR ISNULL(r.routename, N'') LIKE @LikeKeyword
              OR ISNULL(o.routedirection, N'') LIKE @LikeKeyword
              OR ISNULL(o.routestain, N'') LIKE @LikeKeyword
              OR ISNULL(o.routestafinish, N'') LIKE @LikeKeyword
          )
          AND (
              @SortBy <> 'orderdate'
              OR (@DateFrom IS NULL OR o.orderdate >= @DateFrom)
          )
          AND (
              @SortBy <> 'orderdate'
              OR (@DateTo IS NULL OR o.orderdate <= @DateTo)
          )
          AND (
              @SortBy <> 'traveldate'
              OR (@DateFrom IS NULL OR o.traveldate >= @DateFrom)
          )
          AND (
              @SortBy <> 'traveldate'
              OR (@DateTo IS NULL OR o.traveldate <= @DateTo)
          )
        ORDER BY
            CASE WHEN @SortBy = 'orderdate' THEN o.orderdate END ASC,
            CASE WHEN @SortBy = 'orderdate' THEN o.id END ASC,
            CASE WHEN @SortBy = 'traveldate' THEN o.traveldate END ASC,
            CASE WHEN @SortBy = 'traveldate' THEN o.schedule END ASC,
            CASE WHEN @SortBy = 'traveldate' THEN o.id END ASC,
            CASE WHEN @SortBy = 'orderID' AND TRY_CONVERT(BIGINT, o.orderID) IS NULL THEN 1 ELSE 0 END ASC,
            CASE WHEN @SortBy = 'orderID' THEN TRY_CONVERT(BIGINT, o.orderID) END ASC,
            CASE WHEN @SortBy = 'orderID' THEN o.orderID END ASC,
            CASE WHEN @SortBy = 'orderID' THEN o.id END ASC;
        RETURN;
    END;

    IF @Action = N'cancelOrder'
    BEGIN
        DECLARE
            @OrderDbId INT,
            @MemberID VARCHAR(12),
            @TravelDate DATE,
            @Schedule TIME(7),
            @RouteID VARCHAR(50),
            @RouteDirection VARCHAR(50),
            @OrderstateDb VARCHAR(50),
            @PaidOrderedCount INT,
            @SeatId INT,
            @SeatLimit INT,
            @SeatRemain INT;

        SELECT TOP 1
            @OrderDbId = id,
            @MemberID = memberID,
            @TravelDate = traveldate,
            @Schedule = schedule,
            @RouteID = routeID,
            @RouteDirection = routedirection,
            @OrderstateDb = ISNULL(orderstate, '')
        FROM dbo.[訂單表]
        WHERE RTRIM(orderID) = RTRIM(@OrderID)
        ORDER BY id DESC;

        IF @OrderDbId IS NULL
        BEGIN
            SELECT CAST(0 AS bit) AS ok, N'查無此訂單，無法取消' AS [message], 404 AS [status];
            RETURN;
        END;

        IF @OrderstateDb NOT IN ('notpaying', 'paid')
        BEGIN
            SELECT CAST(0 AS bit) AS ok, N'僅未付與已付訂單可以取消' AS [message], 400 AS [status];
            RETURN;
        END;

        BEGIN TRY
            BEGIN TRANSACTION;

            EXEC sys.sp_set_session_context @key = N'AuroraBusWriteScope', @value = N'USP', @read_only = 0;

            UPDATE dbo.[訂單表]
            SET orderstate = 'cancelled',
                paystate = CASE
                    WHEN ISNULL(paystate, '') = 'success' THEN 'success'
                    ELSE paystate
                END
            WHERE RTRIM(orderID) = RTRIM(@OrderID)
              AND orderstate IN ('notpaying', 'paid');

            IF @@ROWCOUNT <= 0
            BEGIN
                ROLLBACK TRANSACTION;
                EXEC sys.sp_set_session_context @key = N'AuroraBusWriteScope', @value = NULL, @read_only = 0;
                SELECT CAST(0 AS bit) AS ok, N'訂單狀態未更新，可能已被其他流程異動' AS [message], 409 AS [status];
                RETURN;
            END;

            SELECT @PaidOrderedCount = ISNULL(SUM(ISNULL(fullticketvalue, 0) + ISNULL(halfticketvalue, 0)), 0)
            FROM dbo.[訂單表]
            WHERE RTRIM(routeID) = RTRIM(@RouteID)
              AND RTRIM(routedirection) = RTRIM(@RouteDirection)
              AND traveldate = CONVERT(date, @TravelDate)
              AND schedule = CONVERT(time, @Schedule)
              AND orderstate = 'paid';

            SELECT TOP 1
                @SeatId = id,
                @SeatLimit = seatlimit
            FROM dbo.[座位表]
            WHERE RTRIM(routeID) = RTRIM(@RouteID)
              AND RTRIM(routedirection) = RTRIM(@RouteDirection)
              AND [date] = CONVERT(date, @TravelDate)
              AND schedule = CONVERT(time, @Schedule)
            ORDER BY id DESC;

            IF @SeatId IS NOT NULL
            BEGIN
                SET @SeatRemain = @SeatLimit - @PaidOrderedCount;

                IF @SeatRemain < 0
                BEGIN
                    ROLLBACK TRANSACTION;
                    EXEC sys.sp_set_session_context @key = N'AuroraBusWriteScope', @value = NULL, @read_only = 0;
                    SELECT CAST(0 AS bit) AS ok, N'座位資料異常：已付款訂票數大於座位上限' AS [message], 400 AS [status];
                    RETURN;
                END;

                UPDATE dbo.[座位表]
                SET seatordered = @PaidOrderedCount,
                    seatremain = @SeatRemain
                WHERE id = @SeatId;
            END;

            COMMIT TRANSACTION;
            EXEC sys.sp_set_session_context @key = N'AuroraBusWriteScope', @value = NULL, @read_only = 0;

            SELECT CAST(1 AS bit) AS ok, N'訂單已取消，座位數已同步校正' AS [message], 200 AS [status];
            RETURN;
        END TRY
        BEGIN CATCH
            IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
            EXEC sys.sp_set_session_context @key = N'AuroraBusWriteScope', @value = NULL, @read_only = 0;
            THROW;
        END CATCH;
    END;

    RAISERROR(N'usp_APTSAHPTTBI 不支援的 Action', 16, 1);
END;
GO

/* ==============================
   APTSpower
   ============================== */

CREATE OR ALTER PROCEDURE dbo.usp_APTSpower
    @EmployeeID VARCHAR(7)
AS
BEGIN
    SET NOCOUNT ON;

    SELECT TOP 1
        RTRIM(employeeID) AS id,
        RTRIM(employeename) AS [name],
        UPPER(RTRIM(employeepurview)) AS powerCode
    FROM dbo.[員工資料]
    WHERE RTRIM(employeeID) = RTRIM(@EmployeeID);
END;
GO
