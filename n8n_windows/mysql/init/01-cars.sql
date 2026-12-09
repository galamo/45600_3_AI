CREATE TABLE IF NOT EXISTS cars (
  id INT AUTO_INCREMENT PRIMARY KEY,
  brand VARCHAR(50) NOT NULL,
  model VARCHAR(50) NOT NULL,
  year SMALLINT NOT NULL,
  type VARCHAR(30) NOT NULL,
  color VARCHAR(30) NOT NULL,
  price DECIMAL(10, 2) NOT NULL,
  mileage INT NOT NULL,
  fuel VARCHAR(20) NOT NULL,
  transmission VARCHAR(20) NOT NULL
);

INSERT INTO cars (brand, model, year, type, color, price, mileage, fuel, transmission) VALUES
('Toyota', 'Camry', 2022, 'sedan', 'silver', 27450.00, 18420, 'hybrid', 'automatic'),
('Honda', 'Civic', 2021, 'sedan', 'blue', 21990.00, 31200, 'petrol', 'automatic'),
('Ford', 'Mustang', 2020, 'coupe', 'red', 34500.00, 22150, 'petrol', 'manual'),
('Tesla', 'Model 3', 2023, 'sedan', 'white', 39990.00, 8600, 'electric', 'automatic'),
('BMW', 'X5', 2019, 'suv', 'black', 42800.00, 45300, 'diesel', 'automatic'),
('Volkswagen', 'Golf', 2018, 'hatchback', 'gray', 16450.00, 61200, 'petrol', 'manual'),
('Jeep', 'Wrangler', 2021, 'suv', 'green', 38900.00, 27840, 'petrol', 'automatic'),
('Audi', 'A4', 2020, 'sedan', 'black', 31200.00, 36410, 'petrol', 'automatic'),
('Hyundai', 'Tucson', 2022, 'suv', 'white', 28750.00, 19330, 'hybrid', 'automatic'),
('Mazda', 'MX-5', 2019, 'convertible', 'red', 24100.00, 29870, 'petrol', 'manual'),
('Chevrolet', 'Silverado', 2021, 'truck', 'blue', 41250.00, 41020, 'diesel', 'automatic'),
('Nissan', 'Leaf', 2022, 'hatchback', 'silver', 22900.00, 15240, 'electric', 'automatic');
