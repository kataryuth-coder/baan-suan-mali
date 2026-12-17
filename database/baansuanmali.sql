-- ============================================================================
-- บ้านสวนมะลิ — ฐานข้อมูลรายรับ–รายจ่ายร้านค้า (MySQL / MariaDB สำหรับ phpMyAdmin)
-- วิธีใช้: เปิด phpMyAdmin -> แท็บ "นำเข้า (Import)" -> เลือกไฟล์นี้แล้วกด "ลงมือ (Go)"
-- ============================================================================

CREATE DATABASE IF NOT EXISTS `baansuanmali_db`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `baansuanmali_db`;

-- 1. ตารางบันทึกรายรับ–รายจ่าย
CREATE TABLE IF NOT EXISTS `ledger_entries` (
  `id` VARCHAR(64) NOT NULL,
  `shop_code` VARCHAR(64) NOT NULL DEFAULT 'baansuanmali',
  `type` ENUM('income', 'expense') NOT NULL,
  `date` DATE NOT NULL,
  `category` VARCHAR(120) NOT NULL,
  `amount` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  `payment` VARCHAR(80) DEFAULT 'เงินสด',
  `note` TEXT NULL,
  `backdated` TINYINT(1) NOT NULL DEFAULT 0,
  `deleted` TINYINT(1) NOT NULL DEFAULT 0,
  `updated_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`),
  INDEX `idx_shop_date` (`shop_code`, `date`),
  INDEX `idx_shop_deleted` (`shop_code`, `deleted`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. ตารางหมวดหมู่รายรับ–รายจ่ายของร้าน (รองรับการเพิ่ม/ลบหมวดหมู่เอง)
CREATE TABLE IF NOT EXISTS `shop_categories` (
  `shop_code` VARCHAR(64) NOT NULL DEFAULT 'baansuanmali',
  `categories_json` LONGTEXT NOT NULL,
  `updated_at` BIGINT NOT NULL,
  PRIMARY KEY (`shop_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
