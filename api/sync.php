<?php
// ============================================================================
// บ้านสวนมะลิ — REST API ซิงค์รายรับ–รายจ่ายและหมวดหมู่กับ MySQL (PDO)
// รองรับ GET (ดึงข้อมูล) และ POST (ซิงค์แบบ Last-Write-Wins)
// ============================================================================

declare(strict_types=1);

$config = require __DIR__ . '/config.php';

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: ' . ($config['cors_origin'] ?? '*'));
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, X-API-Key');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

// ตรวจสอบ API Key (ถ้ามีการตั้งค่าไว้ใน config.php)
$expectedKey = trim((string)($config['api_key'] ?? ''));
if ($expectedKey !== '') {
    $providedKey = trim((string)($_SERVER['HTTP_X_API_KEY'] ?? ''));
    if (!hash_equals($expectedKey, $providedKey)) {
        http_response_code(401);
        echo json_encode(['ok' => false, 'error' => 'API Key ไม่ถูกต้อง'], JSON_UNESCAPED_UNICODE);
        exit;
    }
}

try {
    $dsn = sprintf(
        'mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4',
        $config['db_host'],
        $config['db_port'] ?? '3306',
        $config['db_name']
    );
    $pdo = new PDO($dsn, $config['db_user'], $config['db_pass'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode([
        'ok' => false,
        'error' => 'เชื่อมต่อฐานข้อมูล MySQL ไม่สำเร็จ กรุณาตรวจสอบ api/config.php',
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

$method = $_SERVER['REQUEST_METHOD'];

// ----------------------------------------------------------------------------
// GET: ทดสอบการเชื่อมต่อและดึงข้อมูลทั้งหมดของ shop_code
// ----------------------------------------------------------------------------
if ($method === 'GET') {
    $shopCode = sanitizeShopCode($_GET['shop_code'] ?? 'baansuanmali');

    $entries = fetchEntries($pdo, $shopCode);
    $categoriesRow = fetchCategories($pdo, $shopCode);

    echo json_encode([
        'ok' => true,
        'shop_code' => $shopCode,
        'transactions' => $entries,
        'categories' => $categoriesRow ? json_decode($categoriesRow['categories_json'], true) : null,
        'categories_updated_at' => $categoriesRow ? (int)$categoriesRow['updated_at'] : 0,
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

// ----------------------------------------------------------------------------
// POST: ซิงค์ข้อมูลสองทาง (Merge by updated_at — Last-Write-Wins)
// ----------------------------------------------------------------------------
if ($method === 'POST') {
    $raw = file_get_contents('php://input');
    $body = json_decode($raw ?: '{}', true);
    if (!is_array($body)) {
        http_response_code(400);
        echo json_encode(['ok' => false, 'error' => 'รูปแบบ JSON ไม่ถูกต้อง'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $shopCode = sanitizeShopCode($body['shop_code'] ?? 'baansuanmali');
    $clientTxs = is_array($body['transactions'] ?? null) ? $body['transactions'] : [];
    $clientCats = is_array($body['categories'] ?? null) ? $body['categories'] : null;
    $clientCatsUpdatedAt = (int)($body['categories_updated_at'] ?? 0);

    try {
        $pdo->beginTransaction();

        $upsertStmt = $pdo->prepare(
            'INSERT INTO ledger_entries
                (id, shop_code, type, date, category, amount, payment, note, backdated, deleted, updated_at)
             VALUES
                (:id, :shop_code, :type, :date, :category, :amount, :payment, :note, :backdated, :deleted, :updated_at)
             ON DUPLICATE KEY UPDATE
                type = IF(VALUES(updated_at) >= updated_at, VALUES(type), type),
                date = IF(VALUES(updated_at) >= updated_at, VALUES(date), date),
                category = IF(VALUES(updated_at) >= updated_at, VALUES(category), category),
                amount = IF(VALUES(updated_at) >= updated_at, VALUES(amount), amount),
                payment = IF(VALUES(updated_at) >= updated_at, VALUES(payment), payment),
                note = IF(VALUES(updated_at) >= updated_at, VALUES(note), note),
                backdated = IF(VALUES(updated_at) >= updated_at, VALUES(backdated), backdated),
                deleted = IF(VALUES(updated_at) >= updated_at, VALUES(deleted), deleted),
                updated_at = GREATEST(updated_at, VALUES(updated_at))'
        );

        foreach ($clientTxs as $tx) {
            if (!is_array($tx) || empty($tx['id']) || empty($tx['date'])) {
                continue;
            }
            $type = ($tx['type'] ?? '') === 'expense' ? 'expense' : 'income';
            $upsertStmt->execute([
                ':id' => substr((string)$tx['id'], 0, 64),
                ':shop_code' => $shopCode,
                ':type' => $type,
                ':date' => substr((string)$tx['date'], 0, 10),
                ':category' => mb_substr((string)($tx['category'] ?? 'อื่นๆ'), 0, 120),
                ':amount' => round((float)($tx['amount'] ?? 0), 2),
                ':payment' => mb_substr((string)($tx['payment'] ?? 'เงินสด'), 0, 80),
                ':note' => (string)($tx['note'] ?? ''),
                ':backdated' => !empty($tx['backdated']) ? 1 : 0,
                ':deleted' => !empty($tx['deleted']) ? 1 : 0,
                ':updated_at' => (int)($tx['updatedAt'] ?? $tx['updated_at'] ?? (microtime(true) * 1000)),
            ]);
        }

        // ซิงค์หมวดหมู่ของร้านถ้าฝั่ง Client ใหม่กว่า
        if ($clientCats !== null && isset($clientCats['income'], $clientCats['expense'])) {
            $catStmt = $pdo->prepare(
                'INSERT INTO shop_categories (shop_code, categories_json, updated_at)
                 VALUES (:shop_code, :json, :updated_at)
                 ON DUPLICATE KEY UPDATE
                    categories_json = IF(VALUES(updated_at) >= updated_at, VALUES(categories_json), categories_json),
                    updated_at = GREATEST(updated_at, VALUES(updated_at))'
            );
            $catStmt->execute([
                ':shop_code' => $shopCode,
                ':json' => json_encode($clientCats, JSON_UNESCAPED_UNICODE),
                ':updated_at' => $clientCatsUpdatedAt > 0 ? $clientCatsUpdatedAt : (int)(microtime(true) * 1000),
            ]);
        }

        $pdo->commit();

        $mergedEntries = fetchEntries($pdo, $shopCode);
        $mergedCatsRow = fetchCategories($pdo, $shopCode);

        echo json_encode([
            'ok' => true,
            'shop_code' => $shopCode,
            'transactions' => $mergedEntries,
            'categories' => $mergedCatsRow ? json_decode($mergedCatsRow['categories_json'], true) : $clientCats,
            'categories_updated_at' => $mergedCatsRow ? (int)$mergedCatsRow['updated_at'] : $clientCatsUpdatedAt,
        ], JSON_UNESCAPED_UNICODE);
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        http_response_code(500);
        echo json_encode([
            'ok' => false,
            'error' => 'เกิดข้อผิดพลาดขณะบันทึกข้อมูลลง MySQL',
        ], JSON_UNESCAPED_UNICODE);
    }
    exit;
}

http_response_code(405);
echo json_encode(['ok' => false, 'error' => 'Method not allowed'], JSON_UNESCAPED_UNICODE);

function sanitizeShopCode(string $raw): string {
    $clean = preg_replace('/[^a-zA-Z0-9_-]/', '', trim($raw));
    return $clean !== '' ? substr($clean, 0, 64) : 'baansuanmali';
}

function fetchEntries(PDO $pdo, string $shopCode): array {
    $stmt = $pdo->prepare(
        'SELECT id, type, date, category, amount, payment, note, backdated, deleted, updated_at
         FROM ledger_entries
         WHERE shop_code = :shop_code
         ORDER BY date DESC, updated_at DESC'
    );
    $stmt->execute([':shop_code' => $shopCode]);
    $rows = $stmt->fetchAll();

    return array_map(static function (array $r): array {
        return [
            'id' => $r['id'],
            'type' => $r['type'],
            'date' => $r['date'],
            'category' => $r['category'],
            'amount' => (float)$r['amount'],
            'payment' => $r['payment'] ?? 'เงินสด',
            'note' => $r['note'] ?? '',
            'backdated' => (bool)$r['backdated'],
            'deleted' => (bool)$r['deleted'],
            'updatedAt' => (int)$r['updated_at'],
        ];
    }, $rows);
}

function fetchCategories(PDO $pdo, string $shopCode): ?array {
    $stmt = $pdo->prepare(
        'SELECT categories_json, updated_at FROM shop_categories WHERE shop_code = :shop_code LIMIT 1'
    );
    $stmt->execute([':shop_code' => $shopCode]);
    $row = $stmt->fetch();
    return $row ?: null;
}
