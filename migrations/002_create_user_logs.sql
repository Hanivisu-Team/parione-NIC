-- Creates user_logs table to track client/user requests for metrics
CREATE TABLE IF NOT EXISTS user_logs (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  client_id BIGINT NOT NULL,
  user_id BIGINT DEFAULT NULL,
  product ENUM('einvoice','ewaybill') NOT NULL,
  endpoint VARCHAR(1000) NOT NULL,
  method VARCHAR(10),
  ip VARCHAR(100),
  user_agent VARCHAR(1000),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_client_product_created (client_id, product, created_at),
  INDEX idx_product_created (product, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
