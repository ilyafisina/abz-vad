-- AlterTable
ALTER TABLE `request_items` ADD COLUMN `comment` VARCHAR(500) NULL,
    ADD COLUMN `item_name` VARCHAR(200) NULL,
    ADD COLUMN `received_quantity` DECIMAL(15, 3) NOT NULL DEFAULT 0,
    MODIFY `product_id` INTEGER NULL;

-- AlterTable
ALTER TABLE `request_status_history` MODIFY `status` ENUM('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'IN_PROGRESS', 'PARTIALLY_RECEIVED', 'DONE', 'REJECTED', 'CANCELLED') NOT NULL;

-- AlterTable
ALTER TABLE `requests` DROP COLUMN `request_type`,
    ADD COLUMN `close_reason` TEXT NULL,
    ADD COLUMN `expected_date` DATE NULL,
    ADD COLUMN `fulfillment` ENUM('PURCHASE', 'TRANSFER') NULL,
    ADD COLUMN `order_number` VARCHAR(64) NULL,
    ADD COLUMN `ordered_at` DATETIME(3) NULL,
    ADD COLUMN `ordered_by` INTEGER NULL,
    ADD COLUMN `supplier` VARCHAR(255) NULL,
    MODIFY `status` ENUM('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'IN_PROGRESS', 'PARTIALLY_RECEIVED', 'DONE', 'REJECTED', 'CANCELLED') NOT NULL DEFAULT 'DRAFT';

-- AlterTable
ALTER TABLE `stock_operations` ADD COLUMN `approved_at` DATETIME(3) NULL,
    ADD COLUMN `approved_by` INTEGER NULL,
    ADD COLUMN `document_date` DATE NULL,
    ADD COLUMN `document_number` VARCHAR(64) NULL,
    ADD COLUMN `expense_kind` ENUM('PRODUCTION', 'REPAIR', 'EMPLOYEE', 'WRITE_OFF', 'OTHER') NULL,
    ADD COLUMN `recipient` VARCHAR(255) NULL,
    ADD COLUMN `reject_reason` TEXT NULL,
    ADD COLUMN `request_id` INTEGER NULL,
    MODIFY `status` ENUM('DRAFT', 'PENDING_APPROVAL', 'COMPLETED', 'REJECTED', 'CANCELLED') NOT NULL DEFAULT 'COMPLETED';

-- AlterTable
ALTER TABLE `transfers` ADD COLUMN `request_id` INTEGER NULL;

-- CreateIndex
CREATE INDEX `stock_operations_request_id_idx` ON `stock_operations`(`request_id`);

-- CreateIndex
CREATE INDEX `stock_operations_status_idx` ON `stock_operations`(`status`);

-- AddForeignKey
ALTER TABLE `stock_operations` ADD CONSTRAINT `stock_operations_approved_by_fkey` FOREIGN KEY (`approved_by`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_operations` ADD CONSTRAINT `stock_operations_request_id_fkey` FOREIGN KEY (`request_id`) REFERENCES `requests`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `transfers` ADD CONSTRAINT `transfers_request_id_fkey` FOREIGN KEY (`request_id`) REFERENCES `requests`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `requests` ADD CONSTRAINT `requests_ordered_by_fkey` FOREIGN KEY (`ordered_by`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

