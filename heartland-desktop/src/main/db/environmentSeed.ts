import type { Db } from './database'

export interface EnvReadingSeedRow {
  reading_date: string
  temp_0900: number | null
  humidity_0900: number | null
  temp_1530: number | null
  humidity_1530: number | null
  min_temp: number | null
  min_humidity: number | null
  max_temp: number | null
  max_humidity: number | null
}

export const HEL_F_20A_SEED_READINGS: readonly EnvReadingSeedRow[] = [
  {
    "reading_date": "2025-01-01",
    "temp_0900": 26.0,
    "humidity_0900": 59.0,
    "temp_1530": 27.2,
    "humidity_1530": 71.0,
    "min_temp": 23.7,
    "min_humidity": 54.0,
    "max_temp": 28.5,
    "max_humidity": 89.0
  },
  {
    "reading_date": "2025-01-02",
    "temp_0900": 23.9,
    "humidity_0900": 66.0,
    "temp_1530": 24.8,
    "humidity_1530": 70.0,
    "min_temp": 24.6,
    "min_humidity": 68.0,
    "max_temp": 29.0,
    "max_humidity": 79.0
  },
  {
    "reading_date": "2025-01-03",
    "temp_0900": 26.0,
    "humidity_0900": 59.0,
    "temp_1530": 25.4,
    "humidity_1530": 41.0,
    "min_temp": 29.2,
    "min_humidity": 74.0,
    "max_temp": 27.6,
    "max_humidity": 68.0
  },
  {
    "reading_date": "2025-01-04",
    "temp_0900": 23.9,
    "humidity_0900": 70.0,
    "temp_1530": 28.3,
    "humidity_1530": 70.0,
    "min_temp": 27.6,
    "min_humidity": 69.0,
    "max_temp": 26.7,
    "max_humidity": 76.0
  },
  {
    "reading_date": "2025-01-05",
    "temp_0900": 28.7,
    "humidity_0900": 56.0,
    "temp_1530": 29.0,
    "humidity_1530": 79.0,
    "min_temp": 28.4,
    "min_humidity": 67.0,
    "max_temp": 29.9,
    "max_humidity": 78.0
  },
  {
    "reading_date": "2025-01-06",
    "temp_0900": 25.7,
    "humidity_0900": 66.0,
    "temp_1530": 25.8,
    "humidity_1530": 65.0,
    "min_temp": 27.9,
    "min_humidity": 74.0,
    "max_temp": 24.8,
    "max_humidity": 77.0
  },
  {
    "reading_date": "2025-01-07",
    "temp_0900": 29.0,
    "humidity_0900": 58.0,
    "temp_1530": 25.3,
    "humidity_1530": 63.0,
    "min_temp": 29.3,
    "min_humidity": 76.0,
    "max_temp": 29.4,
    "max_humidity": 79.0
  },
  {
    "reading_date": "2025-01-08",
    "temp_0900": 24.4,
    "humidity_0900": 53.0,
    "temp_1530": 27.1,
    "humidity_1530": 63.0,
    "min_temp": 28.9,
    "min_humidity": 80.0,
    "max_temp": 27.1,
    "max_humidity": 67.0
  },
  {
    "reading_date": "2025-01-09",
    "temp_0900": 23.8,
    "humidity_0900": 60.0,
    "temp_1530": 25.5,
    "humidity_1530": 50.0,
    "min_temp": 24.8,
    "min_humidity": 58.0,
    "max_temp": 29.1,
    "max_humidity": 78.0
  },
  {
    "reading_date": "2025-01-10",
    "temp_0900": 23.6,
    "humidity_0900": 78.0,
    "temp_1530": 25.3,
    "humidity_1530": 69.0,
    "min_temp": 25.8,
    "min_humidity": 50.0,
    "max_temp": 27.8,
    "max_humidity": 75.0
  },
  {
    "reading_date": "2025-01-11",
    "temp_0900": 30.9,
    "humidity_0900": 80.0,
    "temp_1530": 23.5,
    "humidity_1530": 70.0,
    "min_temp": 29.0,
    "min_humidity": 70.0,
    "max_temp": 28.9,
    "max_humidity": 80.0
  },
  {
    "reading_date": "2025-01-12",
    "temp_0900": 25.6,
    "humidity_0900": 90.0,
    "temp_1530": 29.0,
    "humidity_1530": 79.0,
    "min_temp": 27.5,
    "min_humidity": 75.0,
    "max_temp": 24.5,
    "max_humidity": 69.0
  },
  {
    "reading_date": "2025-01-13",
    "temp_0900": 25.8,
    "humidity_0900": 79.0,
    "temp_1530": 26.1,
    "humidity_1530": 70.0,
    "min_temp": 26.1,
    "min_humidity": 60.0,
    "max_temp": 25.6,
    "max_humidity": 72.0
  },
  {
    "reading_date": "2025-01-14",
    "temp_0900": 27.8,
    "humidity_0900": 71.0,
    "temp_1530": 27.9,
    "humidity_1530": 62.0,
    "min_temp": 28.6,
    "min_humidity": 80.0,
    "max_temp": 30.1,
    "max_humidity": 50.0
  },
  {
    "reading_date": "2025-01-15",
    "temp_0900": 25.0,
    "humidity_0900": 61.0,
    "temp_1530": 24.1,
    "humidity_1530": 46.0,
    "min_temp": 29.9,
    "min_humidity": 68.0,
    "max_temp": 28.7,
    "max_humidity": 67.0
  },
  {
    "reading_date": "2025-01-16",
    "temp_0900": 29.0,
    "humidity_0900": 49.0,
    "temp_1530": 25.6,
    "humidity_1530": 54.0,
    "min_temp": 24.9,
    "min_humidity": 69.0,
    "max_temp": 29.4,
    "max_humidity": 66.0
  },
  {
    "reading_date": "2025-01-17",
    "temp_0900": 27.5,
    "humidity_0900": 54.0,
    "temp_1530": 25.3,
    "humidity_1530": 61.0,
    "min_temp": 25.9,
    "min_humidity": 58.0,
    "max_temp": 27.4,
    "max_humidity": 79.0
  },
  {
    "reading_date": "2025-01-18",
    "temp_0900": 24.5,
    "humidity_0900": 60.0,
    "temp_1530": 28.6,
    "humidity_1530": 59.0,
    "min_temp": 25.9,
    "min_humidity": 53.0,
    "max_temp": 29.2,
    "max_humidity": 78.0
  },
  {
    "reading_date": "2025-01-19",
    "temp_0900": 22.3,
    "humidity_0900": 70.0,
    "temp_1530": 29.2,
    "humidity_1530": 69.0,
    "min_temp": 24.0,
    "min_humidity": 72.0,
    "max_temp": 28.5,
    "max_humidity": 74.0
  },
  {
    "reading_date": "2025-01-20",
    "temp_0900": 24.9,
    "humidity_0900": 55.0,
    "temp_1530": 26.2,
    "humidity_1530": 50.0,
    "min_temp": 28.0,
    "min_humidity": 68.0,
    "max_temp": 26.6,
    "max_humidity": 79.0
  },
  {
    "reading_date": "2025-01-21",
    "temp_0900": 28.0,
    "humidity_0900": 70.0,
    "temp_1530": 25.4,
    "humidity_1530": 64.0,
    "min_temp": 21.1,
    "min_humidity": 69.0,
    "max_temp": 26.3,
    "max_humidity": 85.0
  },
  {
    "reading_date": "2025-01-22",
    "temp_0900": 24.9,
    "humidity_0900": 90.0,
    "temp_1530": 27.8,
    "humidity_1530": 60.0,
    "min_temp": 21.1,
    "min_humidity": 60.0,
    "max_temp": 30.0,
    "max_humidity": 78.0
  },
  {
    "reading_date": "2025-01-23",
    "temp_0900": 25.1,
    "humidity_0900": 74.0,
    "temp_1530": 29.3,
    "humidity_1530": 78.0,
    "min_temp": 21.1,
    "min_humidity": 22.0,
    "max_temp": 33.6,
    "max_humidity": 86.0
  },
  {
    "reading_date": "2025-01-24",
    "temp_0900": 25.5,
    "humidity_0900": 74.0,
    "temp_1530": 29.3,
    "humidity_1530": 51.0,
    "min_temp": 21.1,
    "min_humidity": 22.0,
    "max_temp": 33.6,
    "max_humidity": 86.0
  },
  {
    "reading_date": "2025-01-25",
    "temp_0900": 24.5,
    "humidity_0900": 72.0,
    "temp_1530": 28.7,
    "humidity_1530": 48.0,
    "min_temp": 21.1,
    "min_humidity": 22.0,
    "max_temp": 33.6,
    "max_humidity": 86.0
  },
  {
    "reading_date": "2025-01-26",
    "temp_0900": 25.5,
    "humidity_0900": 72.0,
    "temp_1530": 29.9,
    "humidity_1530": 54.0,
    "min_temp": 24.6,
    "min_humidity": 22.0,
    "max_temp": 33.6,
    "max_humidity": 86.0
  },
  {
    "reading_date": "2025-01-27",
    "temp_0900": 25.4,
    "humidity_0900": 79.0,
    "temp_1530": 26.5,
    "humidity_1530": 50.0,
    "min_temp": 24.6,
    "min_humidity": 49.0,
    "max_temp": 29.2,
    "max_humidity": 79.0
  },
  {
    "reading_date": "2025-01-28",
    "temp_0900": 24.8,
    "humidity_0900": 53.0,
    "temp_1530": 27.5,
    "humidity_1530": 45.0,
    "min_temp": 24.4,
    "min_humidity": 44.0,
    "max_temp": 27.9,
    "max_humidity": 66.0
  },
  {
    "reading_date": "2025-01-29",
    "temp_0900": 25.6,
    "humidity_0900": 50.0,
    "temp_1530": 27.7,
    "humidity_1530": 43.0,
    "min_temp": 24.7,
    "min_humidity": 48.0,
    "max_temp": 28.3,
    "max_humidity": 70.0
  },
  {
    "reading_date": "2025-01-30",
    "temp_0900": 26.6,
    "humidity_0900": 66.0,
    "temp_1530": 27.5,
    "humidity_1530": 47.0,
    "min_temp": 24.6,
    "min_humidity": 49.0,
    "max_temp": 27.3,
    "max_humidity": 73.0
  },
  {
    "reading_date": "2025-01-31",
    "temp_0900": 26.8,
    "humidity_0900": 68.0,
    "temp_1530": 28.3,
    "humidity_1530": 42.0,
    "min_temp": 23.9,
    "min_humidity": 58.0,
    "max_temp": 28.4,
    "max_humidity": 78.0
  },
  {
    "reading_date": "2025-02-01",
    "temp_0900": 26.0,
    "humidity_0900": 65.0,
    "temp_1530": 26.5,
    "humidity_1530": 59.0,
    "min_temp": 22.0,
    "min_humidity": 33.6,
    "max_temp": 28.5,
    "max_humidity": 86.0
  },
  {
    "reading_date": "2025-02-02",
    "temp_0900": 23.9,
    "humidity_0900": 66.0,
    "temp_1530": 24.8,
    "humidity_1530": 70.0,
    "min_temp": 24.6,
    "min_humidity": 68.0,
    "max_temp": 29.0,
    "max_humidity": 79.0
  },
  {
    "reading_date": "2025-02-03",
    "temp_0900": 26.0,
    "humidity_0900": 59.0,
    "temp_1530": 25.4,
    "humidity_1530": 41.0,
    "min_temp": 29.2,
    "min_humidity": 74.0,
    "max_temp": 27.6,
    "max_humidity": 68.0
  },
  {
    "reading_date": "2025-02-04",
    "temp_0900": 26.6,
    "humidity_0900": 74.0,
    "temp_1530": 30.5,
    "humidity_1530": 50.0,
    "min_temp": 22.0,
    "min_humidity": 31.0,
    "max_temp": 26.7,
    "max_humidity": 80.0
  },
  {
    "reading_date": "2025-02-05",
    "temp_0900": 23.9,
    "humidity_0900": 70.0,
    "temp_1530": 28.2,
    "humidity_1530": 70.0,
    "min_temp": 68.0,
    "min_humidity": 26.7,
    "max_temp": 29.9,
    "max_humidity": 76.0
  },
  {
    "reading_date": "2025-02-06",
    "temp_0900": 26.6,
    "humidity_0900": 72.0,
    "temp_1530": 24.8,
    "humidity_1530": 69.0,
    "min_temp": 22.0,
    "min_humidity": 33.6,
    "max_temp": 24.8,
    "max_humidity": 86.0
  },
  {
    "reading_date": "2025-02-07",
    "temp_0900": 28.3,
    "humidity_0900": 59.0,
    "temp_1530": 25.3,
    "humidity_1530": 70.0,
    "min_temp": 22.0,
    "min_humidity": 34.0,
    "max_temp": 29.4,
    "max_humidity": 80.0
  },
  {
    "reading_date": "2025-02-08",
    "temp_0900": 24.7,
    "humidity_0900": 71.0,
    "temp_1530": 28.3,
    "humidity_1530": 76.0,
    "min_temp": 22.0,
    "min_humidity": 33.6,
    "max_temp": 27.1,
    "max_humidity": 86.0
  },
  {
    "reading_date": "2025-02-09",
    "temp_0900": 23.9,
    "humidity_0900": 70.0,
    "temp_1530": 26.5,
    "humidity_1530": 60.0,
    "min_temp": 22.0,
    "min_humidity": 34.0,
    "max_temp": 29.1,
    "max_humidity": 80.0
  },
  {
    "reading_date": "2025-02-10",
    "temp_0900": 27.5,
    "humidity_0900": 40.0,
    "temp_1530": 32.9,
    "humidity_1530": 60.0,
    "min_temp": 22.0,
    "min_humidity": 34.34,
    "max_temp": 27.8,
    "max_humidity": 80.0
  },
  {
    "reading_date": "2025-02-11",
    "temp_0900": 26.5,
    "humidity_0900": 65.0,
    "temp_1530": 32.6,
    "humidity_1530": 47.0,
    "min_temp": 22.0,
    "min_humidity": 33.6,
    "max_temp": 28.9,
    "max_humidity": 80.0
  },
  {
    "reading_date": "2025-02-12",
    "temp_0900": 28.1,
    "humidity_0900": 71.0,
    "temp_1530": 33.4,
    "humidity_1530": 34.0,
    "min_temp": 68.0,
    "min_humidity": 34.2,
    "max_temp": 24.5,
    "max_humidity": 86.0
  },
  {
    "reading_date": "2025-02-13",
    "temp_0900": 26.6,
    "humidity_0900": 74.0,
    "temp_1530": 30.2,
    "humidity_1530": 73.0,
    "min_temp": 22.0,
    "min_humidity": 34.2,
    "max_temp": 25.6,
    "max_humidity": 80.0
  },
  {
    "reading_date": "2025-02-14",
    "temp_0900": 26.2,
    "humidity_0900": 76.0,
    "temp_1530": 32.6,
    "humidity_1530": 35.0,
    "min_temp": 22.0,
    "min_humidity": 33.6,
    "max_temp": 30.1,
    "max_humidity": 80.0
  },
  {
    "reading_date": "2025-02-15",
    "temp_0900": 24.7,
    "humidity_0900": 65.0,
    "temp_1530": 29.3,
    "humidity_1530": 76.0,
    "min_temp": 22.0,
    "min_humidity": 34.2,
    "max_temp": 28.7,
    "max_humidity": 80.0
  },
  {
    "reading_date": "2025-02-16",
    "temp_0900": 26.5,
    "humidity_0900": 75.0,
    "temp_1530": 24.8,
    "humidity_1530": 70.0,
    "min_temp": 22.0,
    "min_humidity": 34.2,
    "max_temp": 29.4,
    "max_humidity": 86.0
  },
  {
    "reading_date": "2025-02-17",
    "temp_0900": 26.8,
    "humidity_0900": 56.0,
    "temp_1530": 32.0,
    "humidity_1530": 35.0,
    "min_temp": 22.0,
    "min_humidity": 33.6,
    "max_temp": 27.4,
    "max_humidity": 80.0
  },
  {
    "reading_date": "2025-02-18",
    "temp_0900": 27.3,
    "humidity_0900": 60.0,
    "temp_1530": 32.3,
    "humidity_1530": 72.0,
    "min_temp": 22.0,
    "min_humidity": 34.2,
    "max_temp": 29.2,
    "max_humidity": 86.0
  },
  {
    "reading_date": "2025-02-19",
    "temp_0900": 27.3,
    "humidity_0900": 74.0,
    "temp_1530": 24.8,
    "humidity_1530": 59.0,
    "min_temp": 22.0,
    "min_humidity": 33.6,
    "max_temp": 28.5,
    "max_humidity": 80.0
  },
  {
    "reading_date": "2025-02-20",
    "temp_0900": 24.7,
    "humidity_0900": 64.0,
    "temp_1530": 33.3,
    "humidity_1530": 32.0,
    "min_temp": 22.0,
    "min_humidity": 34.2,
    "max_temp": 26.6,
    "max_humidity": 80.0
  },
  {
    "reading_date": "2025-02-21",
    "temp_0900": 26.6,
    "humidity_0900": 72.0,
    "temp_1530": 35.9,
    "humidity_1530": 10.0,
    "min_temp": 22.0,
    "min_humidity": 36.0,
    "max_temp": 26.3,
    "max_humidity": 80.0
  },
  {
    "reading_date": "2025-02-22",
    "temp_0900": 24.7,
    "humidity_0900": 74.0,
    "temp_1530": 35.9,
    "humidity_1530": 10.0,
    "min_temp": 22.0,
    "min_humidity": 36.3,
    "max_temp": 30.0,
    "max_humidity": 80.0
  },
  {
    "reading_date": "2025-02-23",
    "temp_0900": 23.9,
    "humidity_0900": 65.0,
    "temp_1530": 35.9,
    "humidity_1530": 10.0,
    "min_temp": 10.0,
    "min_humidity": 34.2,
    "max_temp": 33.6,
    "max_humidity": 80.0
  },
  {
    "reading_date": "2025-02-24",
    "temp_0900": 28.1,
    "humidity_0900": 73.0,
    "temp_1530": 36.1,
    "humidity_1530": 10.0,
    "min_temp": 10.0,
    "min_humidity": 36.3,
    "max_temp": 33.6,
    "max_humidity": 80.0
  },
  {
    "reading_date": "2025-02-25",
    "temp_0900": 27.1,
    "humidity_0900": 69.0,
    "temp_1530": 36.2,
    "humidity_1530": 10.0,
    "min_temp": 10.0,
    "min_humidity": 22.0,
    "max_temp": 33.6,
    "max_humidity": 86.0
  },
  {
    "reading_date": "2025-02-26",
    "temp_0900": 25.5,
    "humidity_0900": 67.0,
    "temp_1530": 35.9,
    "humidity_1530": 10.0,
    "min_temp": 10.0,
    "min_humidity": 22.0,
    "max_temp": 33.6,
    "max_humidity": 86.0
  },
  {
    "reading_date": "2025-02-27",
    "temp_0900": 25.4,
    "humidity_0900": 79.0,
    "temp_1530": 26.5,
    "humidity_1530": 50.0,
    "min_temp": 10.0,
    "min_humidity": 49.0,
    "max_temp": 29.2,
    "max_humidity": 79.0
  },
  {
    "reading_date": "2025-02-28",
    "temp_0900": 24.8,
    "humidity_0900": 53.0,
    "temp_1530": 27.5,
    "humidity_1530": 45.0,
    "min_temp": 10.0,
    "min_humidity": 44.0,
    "max_temp": 27.9,
    "max_humidity": 66.0
  },
  {
    "reading_date": "2025-03-01",
    "temp_0900": 26.1,
    "humidity_0900": 65.0,
    "temp_1530": 29.6,
    "humidity_1530": 22.0,
    "min_temp": 22.0,
    "min_humidity": 33.6,
    "max_temp": 33.6,
    "max_humidity": 86.0
  },
  {
    "reading_date": "2025-03-02",
    "temp_0900": 23.9,
    "humidity_0900": 66.0,
    "temp_1530": 24.8,
    "humidity_1530": 70.0,
    "min_temp": 24.6,
    "min_humidity": 68.0,
    "max_temp": 29.0,
    "max_humidity": 79.0
  },
  {
    "reading_date": "2025-03-03",
    "temp_0900": 26.0,
    "humidity_0900": 59.0,
    "temp_1530": 25.4,
    "humidity_1530": 41.0,
    "min_temp": 29.2,
    "min_humidity": 74.0,
    "max_temp": 27.6,
    "max_humidity": 68.0
  },
  {
    "reading_date": "2025-03-04",
    "temp_0900": 24.7,
    "humidity_0900": 71.0,
    "temp_1530": 28.3,
    "humidity_1530": 23.0,
    "min_temp": 22.0,
    "min_humidity": 31.0,
    "max_temp": 34.0,
    "max_humidity": 80.0
  },
  {
    "reading_date": "2025-03-05",
    "temp_0900": 23.9,
    "humidity_0900": 70.0,
    "temp_1530": 25.3,
    "humidity_1530": 22.0,
    "min_temp": 68.0,
    "min_humidity": 26.7,
    "max_temp": 33.6,
    "max_humidity": 80.0
  },
  {
    "reading_date": "2025-03-06",
    "temp_0900": 26.6,
    "humidity_0900": 74.0,
    "temp_1530": 30.2,
    "humidity_1530": 22.0,
    "min_temp": 22.0,
    "min_humidity": 33.6,
    "max_temp": 29.0,
    "max_humidity": 86.0
  },
  {
    "reading_date": "2025-03-07",
    "temp_0900": 27.5,
    "humidity_0900": 40.0,
    "temp_1530": 32.9,
    "humidity_1530": 22.0,
    "min_temp": 22.0,
    "min_humidity": 34.0,
    "max_temp": 33.6,
    "max_humidity": 78.0
  },
  {
    "reading_date": "2025-03-08",
    "temp_0900": 27.1,
    "humidity_0900": 67.0,
    "temp_1530": 35.9,
    "humidity_1530": 10.0,
    "min_temp": 22.0,
    "min_humidity": 33.6,
    "max_temp": 36.3,
    "max_humidity": 80.0
  },
  {
    "reading_date": "2025-03-09",
    "temp_0900": 24.7,
    "humidity_0900": 65.0,
    "temp_1530": 29.3,
    "humidity_1530": 22.0,
    "min_temp": 22.0,
    "min_humidity": 34.0,
    "max_temp": 34.2,
    "max_humidity": 86.0
  },
  {
    "reading_date": "2025-03-10",
    "temp_0900": 25.8,
    "humidity_0900": 71.0,
    "temp_1530": 27.9,
    "humidity_1530": 22.0,
    "min_temp": 22.0,
    "min_humidity": 34.34,
    "max_temp": 32.0,
    "max_humidity": 74.0
  },
  {
    "reading_date": "2025-03-11",
    "temp_0900": 24.7,
    "humidity_0900": 72.0,
    "temp_1530": 35.9,
    "humidity_1530": 23.0,
    "min_temp": 22.0,
    "min_humidity": 33.6,
    "max_temp": 34.0,
    "max_humidity": 67.0
  },
  {
    "reading_date": "2025-03-12",
    "temp_0900": 25.4,
    "humidity_0900": 79.0,
    "temp_1530": 26.1,
    "humidity_1530": 50.0,
    "min_temp": 68.0,
    "min_humidity": 34.2,
    "max_temp": 28.9,
    "max_humidity": 73.0
  },
  {
    "reading_date": "2025-03-13",
    "temp_0900": 27.5,
    "humidity_0900": 60.0,
    "temp_1530": 28.6,
    "humidity_1530": 53.0,
    "min_temp": 22.0,
    "min_humidity": 34.2,
    "max_temp": 28.7,
    "max_humidity": 74.0
  },
  {
    "reading_date": "2025-03-14",
    "temp_0900": 23.9,
    "humidity_0900": 75.0,
    "temp_1530": 33.2,
    "humidity_1530": 63.0,
    "min_temp": 22.0,
    "min_humidity": 33.6,
    "max_temp": 27.8,
    "max_humidity": 76.0
  },
  {
    "reading_date": "2025-03-15",
    "temp_0900": 24.6,
    "humidity_0900": 76.0,
    "temp_1530": 34.1,
    "humidity_1530": 67.0,
    "min_temp": 22.0,
    "min_humidity": 34.2,
    "max_temp": 29.1,
    "max_humidity": 79.0
  },
  {
    "reading_date": "2025-03-16",
    "temp_0900": 23.8,
    "humidity_0900": 55.0,
    "temp_1530": 30.9,
    "humidity_1530": 33.0,
    "min_temp": 22.0,
    "min_humidity": 34.2,
    "max_temp": 31.2,
    "max_humidity": 82.0
  },
  {
    "reading_date": "2025-03-17",
    "temp_0900": 26.0,
    "humidity_0900": 85.0,
    "temp_1530": 29.0,
    "humidity_1530": 22.0,
    "min_temp": 22.0,
    "min_humidity": 33.6,
    "max_temp": 32.7,
    "max_humidity": 81.0
  },
  {
    "reading_date": "2025-03-18",
    "temp_0900": 25.4,
    "humidity_0900": 62.0,
    "temp_1530": 27.4,
    "humidity_1530": 30.0,
    "min_temp": 22.0,
    "min_humidity": 34.2,
    "max_temp": 31.3,
    "max_humidity": 66.0
  },
  {
    "reading_date": "2025-03-19",
    "temp_0900": 23.5,
    "humidity_0900": 65.0,
    "temp_1530": 31.2,
    "humidity_1530": 23.0,
    "min_temp": 22.0,
    "min_humidity": 33.6,
    "max_temp": 29.3,
    "max_humidity": 79.0
  },
  {
    "reading_date": "2025-03-20",
    "temp_0900": 24.6,
    "humidity_0900": 70.0,
    "temp_1530": 35.8,
    "humidity_1530": 23.2,
    "min_temp": 22.0,
    "min_humidity": 34.2,
    "max_temp": 34.0,
    "max_humidity": 65.0
  },
  {
    "reading_date": "2025-03-21",
    "temp_0900": 24.9,
    "humidity_0900": 73.0,
    "temp_1530": 26.6,
    "humidity_1530": 22.1,
    "min_temp": 22.0,
    "min_humidity": 36.0,
    "max_temp": 33.6,
    "max_humidity": 77.0
  },
  {
    "reading_date": "2025-03-22",
    "temp_0900": 27.6,
    "humidity_0900": 75.0,
    "temp_1530": 35.6,
    "humidity_1530": 29.9,
    "min_temp": 22.0,
    "min_humidity": 36.3,
    "max_temp": 36.2,
    "max_humidity": 80.0
  },
  {
    "reading_date": "2025-03-23",
    "temp_0900": 25.8,
    "humidity_0900": 65.0,
    "temp_1530": 32.4,
    "humidity_1530": 25.0,
    "min_temp": 10.0,
    "min_humidity": 34.2,
    "max_temp": 29.6,
    "max_humidity": 86.0
  },
  {
    "reading_date": "2025-03-24",
    "temp_0900": 26.3,
    "humidity_0900": 75.0,
    "temp_1530": 28.5,
    "humidity_1530": 44.0,
    "min_temp": 10.0,
    "min_humidity": 36.3,
    "max_temp": 34.0,
    "max_humidity": 84.0
  },
  {
    "reading_date": "2025-03-25",
    "temp_0900": 24.8,
    "humidity_0900": 60.0,
    "temp_1530": 33.1,
    "humidity_1530": 52.0,
    "min_temp": 10.0,
    "min_humidity": 22.0,
    "max_temp": 33.5,
    "max_humidity": 82.0
  },
  {
    "reading_date": "2025-03-26",
    "temp_0900": 27.0,
    "humidity_0900": 69.0,
    "temp_1530": 30.8,
    "humidity_1530": 33.0,
    "min_temp": 10.0,
    "min_humidity": 22.0,
    "max_temp": 28.6,
    "max_humidity": 77.0
  },
  {
    "reading_date": "2025-03-27",
    "temp_0900": 24.4,
    "humidity_0900": 73.0,
    "temp_1530": 27.5,
    "humidity_1530": 62.0,
    "min_temp": 10.0,
    "min_humidity": 49.0,
    "max_temp": 36.2,
    "max_humidity": 86.0
  },
  {
    "reading_date": "2025-03-28",
    "temp_0900": 23.8,
    "humidity_0900": 65.0,
    "temp_1530": 31.9,
    "humidity_1530": 22.0,
    "min_temp": 10.0,
    "min_humidity": 44.0,
    "max_temp": 30.6,
    "max_humidity": 80.0
  },
  {
    "reading_date": "2025-03-29",
    "temp_0900": 25.6,
    "humidity_0900": 71.0,
    "temp_1530": 34.1,
    "humidity_1530": 72.0,
    "min_temp": 24.7,
    "min_humidity": 48.0,
    "max_temp": 28.7,
    "max_humidity": 81.0
  },
  {
    "reading_date": "2025-03-30",
    "temp_0900": 26.6,
    "humidity_0900": 74.0,
    "temp_1530": 26.2,
    "humidity_1530": 76.0,
    "min_temp": 24.6,
    "min_humidity": 49.0,
    "max_temp": 27.6,
    "max_humidity": 78.0
  },
  {
    "reading_date": "2025-03-31",
    "temp_0900": 26.8,
    "humidity_0900": 62.0,
    "temp_1530": 29.2,
    "humidity_1530": 80.0,
    "min_temp": 23.9,
    "min_humidity": 58.0,
    "max_temp": 32.1,
    "max_humidity": 74.0
  },
  {
    "reading_date": "2025-04-01",
    "temp_0900": 27.4,
    "humidity_0900": 66.0,
    "temp_1530": 30.6,
    "humidity_1530": 44.0,
    "min_temp": 21.1,
    "min_humidity": 22.0,
    "max_temp": 36.6,
    "max_humidity": 86.0
  },
  {
    "reading_date": "2025-04-02",
    "temp_0900": 26.0,
    "humidity_0900": 70.0,
    "temp_1530": 32.5,
    "humidity_1530": 58.0,
    "min_temp": 24.0,
    "min_humidity": 61.0,
    "max_temp": 32.8,
    "max_humidity": 83.0
  },
  {
    "reading_date": "2025-04-03",
    "temp_0900": 24.9,
    "humidity_0900": 85.0,
    "temp_1530": 36.3,
    "humidity_1530": 63.0,
    "min_temp": 26.2,
    "min_humidity": 49.0,
    "max_temp": 30.9,
    "max_humidity": 84.0
  },
  {
    "reading_date": "2025-04-04",
    "temp_0900": 25.6,
    "humidity_0900": 64.0,
    "temp_1530": 28.1,
    "humidity_1530": 54.0,
    "min_temp": 23.8,
    "min_humidity": 46.0,
    "max_temp": 33.6,
    "max_humidity": 80.0
  },
  {
    "reading_date": "2025-04-05",
    "temp_0900": 23.5,
    "humidity_0900": 75.0,
    "temp_1530": 35.2,
    "humidity_1530": 66.0,
    "min_temp": 21.1,
    "min_humidity": 50.0,
    "max_temp": 33.6,
    "max_humidity": 86.0
  },
  {
    "reading_date": "2025-04-06",
    "temp_0900": 24.0,
    "humidity_0900": 86.0,
    "temp_1530": 33.5,
    "humidity_1530": 70.0,
    "min_temp": 25.3,
    "min_humidity": 72.0,
    "max_temp": 36.4,
    "max_humidity": 80.0
  },
  {
    "reading_date": "2025-04-07",
    "temp_0900": 26.3,
    "humidity_0900": 76.0,
    "temp_1530": 32.2,
    "humidity_1530": 74.0,
    "min_temp": 27.2,
    "min_humidity": 68.0,
    "max_temp": 34.2,
    "max_humidity": 82.0
  },
  {
    "reading_date": "2025-04-08",
    "temp_0900": 21.2,
    "humidity_0900": 77.0,
    "temp_1530": 30.4,
    "humidity_1530": 82.0,
    "min_temp": 24.5,
    "min_humidity": 73.0,
    "max_temp": 29.4,
    "max_humidity": 83.0
  },
  {
    "reading_date": "2025-04-09",
    "temp_0900": 22.4,
    "humidity_0900": 80.0,
    "temp_1530": 29.6,
    "humidity_1530": 91.0,
    "min_temp": 25.6,
    "min_humidity": 45.0,
    "max_temp": 28.6,
    "max_humidity": 76.0
  },
  {
    "reading_date": "2025-04-10",
    "temp_0900": 24.7,
    "humidity_0900": 64.0,
    "temp_1530": 28.0,
    "humidity_1530": 70.0,
    "min_temp": 29.4,
    "min_humidity": 52.0,
    "max_temp": 30.2,
    "max_humidity": 89.0
  },
  {
    "reading_date": "2025-04-11",
    "temp_0900": 27.2,
    "humidity_0900": 61.0,
    "temp_1530": 27.7,
    "humidity_1530": 60.0,
    "min_temp": 30.2,
    "min_humidity": 59.0,
    "max_temp": 35.3,
    "max_humidity": 69.0
  },
  {
    "reading_date": "2025-04-12",
    "temp_0900": 26.2,
    "humidity_0900": 59.0,
    "temp_1530": 29.1,
    "humidity_1530": 65.0,
    "min_temp": 36.2,
    "min_humidity": 64.1,
    "max_temp": 33.6,
    "max_humidity": 79.0
  },
  {
    "reading_date": "2025-04-13",
    "temp_0900": 25.6,
    "humidity_0900": 66.0,
    "temp_1530": 26.5,
    "humidity_1530": 72.0,
    "min_temp": 34.3,
    "min_humidity": 63.2,
    "max_temp": 34.2,
    "max_humidity": 69.0
  },
  {
    "reading_date": "2025-04-14",
    "temp_0900": 28.1,
    "humidity_0900": 73.0,
    "temp_1530": 28.5,
    "humidity_1530": 59.0,
    "min_temp": 24.2,
    "min_humidity": 70.0,
    "max_temp": 31.8,
    "max_humidity": 90.0
  },
  {
    "reading_date": "2025-04-15",
    "temp_0900": 27.4,
    "humidity_0900": 62.0,
    "temp_1530": 33.2,
    "humidity_1530": 83.0,
    "min_temp": 23.1,
    "min_humidity": 32.0,
    "max_temp": 27.6,
    "max_humidity": 81.0
  },
  {
    "reading_date": "2025-04-16",
    "temp_0900": 23.6,
    "humidity_0900": 55.0,
    "temp_1530": 34.1,
    "humidity_1530": 66.0,
    "min_temp": 22.1,
    "min_humidity": 22.0,
    "max_temp": 30.9,
    "max_humidity": 83.0
  },
  {
    "reading_date": "2025-04-17",
    "temp_0900": 24.2,
    "humidity_0900": 83.0,
    "temp_1530": 35.1,
    "humidity_1530": 45.0,
    "min_temp": 21.1,
    "min_humidity": 22.0,
    "max_temp": 29.6,
    "max_humidity": 81.0
  },
  {
    "reading_date": "2025-04-18",
    "temp_0900": 25.4,
    "humidity_0900": 62.0,
    "temp_1530": 27.4,
    "humidity_1530": 30.0,
    "min_temp": 22.0,
    "min_humidity": 34.2,
    "max_temp": 31.3,
    "max_humidity": 66.0
  },
  {
    "reading_date": "2025-04-19",
    "temp_0900": 23.5,
    "humidity_0900": 65.0,
    "temp_1530": 31.2,
    "humidity_1530": 23.0,
    "min_temp": 22.0,
    "min_humidity": 33.6,
    "max_temp": 29.3,
    "max_humidity": 79.0
  },
  {
    "reading_date": "2025-04-20",
    "temp_0900": 24.6,
    "humidity_0900": 70.0,
    "temp_1530": 35.8,
    "humidity_1530": 23.2,
    "min_temp": 22.0,
    "min_humidity": 34.2,
    "max_temp": 34.0,
    "max_humidity": 65.0
  },
  {
    "reading_date": "2025-04-21",
    "temp_0900": 24.9,
    "humidity_0900": 73.0,
    "temp_1530": 26.6,
    "humidity_1530": 22.1,
    "min_temp": 22.0,
    "min_humidity": 36.0,
    "max_temp": 33.6,
    "max_humidity": 77.0
  },
  {
    "reading_date": "2025-04-22",
    "temp_0900": 26.2,
    "humidity_0900": 89.0,
    "temp_1530": 28.2,
    "humidity_1530": 50.0,
    "min_temp": 21.1,
    "min_humidity": 75.4,
    "max_temp": 28.4,
    "max_humidity": 77.0
  },
  {
    "reading_date": "2025-04-23",
    "temp_0900": 23.2,
    "humidity_0900": 76.0,
    "temp_1530": 37.3,
    "humidity_1530": 56.0,
    "min_temp": 22.1,
    "min_humidity": 66.3,
    "max_temp": 29.6,
    "max_humidity": 76.0
  },
  {
    "reading_date": "2025-04-24",
    "temp_0900": 25.5,
    "humidity_0900": 65.0,
    "temp_1530": 32.5,
    "humidity_1530": 65.0,
    "min_temp": 25.6,
    "min_humidity": 76.0,
    "max_temp": 34.2,
    "max_humidity": 80.0
  },
  {
    "reading_date": "2025-04-25",
    "temp_0900": 22.2,
    "humidity_0900": 75.0,
    "temp_1530": 34.2,
    "humidity_1530": 70.0,
    "min_temp": 36.4,
    "min_humidity": 78.0,
    "max_temp": 34.6,
    "max_humidity": 86.0
  },
  {
    "reading_date": "2025-04-26",
    "temp_0900": 26.0,
    "humidity_0900": 64.0,
    "temp_1530": 29.6,
    "humidity_1530": 78.0,
    "min_temp": 33.4,
    "min_humidity": 71.0,
    "max_temp": 36.6,
    "max_humidity": 83.0
  },
  {
    "reading_date": "2025-04-27",
    "temp_0900": 24.3,
    "humidity_0900": 65.0,
    "temp_1530": 30.2,
    "humidity_1530": 80.0,
    "min_temp": 32.6,
    "min_humidity": 69.0,
    "max_temp": 33.4,
    "max_humidity": 84.0
  },
  {
    "reading_date": "2025-04-28",
    "temp_0900": 28.1,
    "humidity_0900": 66.0,
    "temp_1530": 26.5,
    "humidity_1530": 84.0,
    "min_temp": 25.7,
    "min_humidity": 53.0,
    "max_temp": 32.6,
    "max_humidity": 76.0
  },
  {
    "reading_date": "2025-04-29",
    "temp_0900": 29.2,
    "humidity_0900": 73.0,
    "temp_1530": 21.3,
    "humidity_1530": 69.0,
    "min_temp": 33.2,
    "min_humidity": 46.0,
    "max_temp": 31.9,
    "max_humidity": 77.0
  },
  {
    "reading_date": "2025-04-30",
    "temp_0900": 27.2,
    "humidity_0900": 64.0,
    "temp_1530": 27.8,
    "humidity_1530": 72.0,
    "min_temp": 26.5,
    "min_humidity": 64.5,
    "max_temp": 30.2,
    "max_humidity": 85.0
  },
  {
    "reading_date": "2025-05-01",
    "temp_0900": 24.5,
    "humidity_0900": 76.0,
    "temp_1530": 33.2,
    "humidity_1530": 74.0,
    "min_temp": 33.2,
    "min_humidity": 75.0,
    "max_temp": 34.2,
    "max_humidity": 80.0
  },
  {
    "reading_date": "2025-05-02",
    "temp_0900": 23.4,
    "humidity_0900": 60.0,
    "temp_1530": 36.4,
    "humidity_1530": 56.0,
    "min_temp": 22.6,
    "min_humidity": 80.0,
    "max_temp": 33.1,
    "max_humidity": 86.0
  },
  {
    "reading_date": "2025-05-03",
    "temp_0900": 21.5,
    "humidity_0900": 54.0,
    "temp_1530": 32.1,
    "humidity_1530": 50.0,
    "min_temp": 30.1,
    "min_humidity": 84.0,
    "max_temp": 29.1,
    "max_humidity": 80.0
  },
  {
    "reading_date": "2025-05-04",
    "temp_0900": 26.3,
    "humidity_0900": 71.0,
    "temp_1530": 35.3,
    "humidity_1530": 86.0,
    "min_temp": 33.4,
    "min_humidity": 76.0,
    "max_temp": 27.9,
    "max_humidity": 69.0
  },
  {
    "reading_date": "2025-05-05",
    "temp_0900": 22.1,
    "humidity_0900": 55.0,
    "temp_1530": 31.4,
    "humidity_1530": 55.0,
    "min_temp": 29.6,
    "min_humidity": 80.0,
    "max_temp": 24.2,
    "max_humidity": 73.0
  },
  {
    "reading_date": "2025-05-06",
    "temp_0900": 27.8,
    "humidity_0900": 46.0,
    "temp_1530": 35.2,
    "humidity_1530": 83.0,
    "min_temp": 28.4,
    "min_humidity": 81.0,
    "max_temp": 23.4,
    "max_humidity": 76.0
  },
  {
    "reading_date": "2025-05-07",
    "temp_0900": 36.4,
    "humidity_0900": 50.0,
    "temp_1530": 32.3,
    "humidity_1530": 74.0,
    "min_temp": 27.6,
    "min_humidity": 73.0,
    "max_temp": 25.6,
    "max_humidity": 85.0
  },
  {
    "reading_date": "2025-05-08",
    "temp_0900": 33.4,
    "humidity_0900": 51.0,
    "temp_1530": 31.6,
    "humidity_1530": 62.0,
    "min_temp": 22.4,
    "min_humidity": 76.0,
    "max_temp": 28.4,
    "max_humidity": 90.0
  },
  {
    "reading_date": "2025-05-09",
    "temp_0900": 32.6,
    "humidity_0900": 69.0,
    "temp_1530": 30.2,
    "humidity_1530": 46.0,
    "min_temp": 33.5,
    "min_humidity": 80.0,
    "max_temp": 23.2,
    "max_humidity": 69.0
  },
  {
    "reading_date": "2025-05-10",
    "temp_0900": 37.3,
    "humidity_0900": 76.0,
    "temp_1530": 32.1,
    "humidity_1530": 69.0,
    "min_temp": 30.1,
    "min_humidity": 86.0,
    "max_temp": 33.1,
    "max_humidity": 65.0
  },
  {
    "reading_date": "2025-05-11",
    "temp_0900": 30.2,
    "humidity_0900": 70.0,
    "temp_1530": 29.6,
    "humidity_1530": 73.0,
    "min_temp": 23.2,
    "min_humidity": 89.0,
    "max_temp": 36.2,
    "max_humidity": 76.0
  },
  {
    "reading_date": "2025-05-12",
    "temp_0900": 24.6,
    "humidity_0900": 65.0,
    "temp_1530": 24.5,
    "humidity_1530": 72.0,
    "min_temp": 22.1,
    "min_humidity": 66.0,
    "max_temp": 28.0,
    "max_humidity": 84.0
  },
  {
    "reading_date": "2025-05-13",
    "temp_0900": 23.7,
    "humidity_0900": 80.0,
    "temp_1530": 23.2,
    "humidity_1530": 61.0,
    "min_temp": 23.1,
    "min_humidity": 59.0,
    "max_temp": 27.0,
    "max_humidity": 93.0
  },
  {
    "reading_date": "2025-05-14",
    "temp_0900": 21.4,
    "humidity_0900": 68.0,
    "temp_1530": 35.0,
    "humidity_1530": 54.0,
    "min_temp": 22.1,
    "min_humidity": 54.0,
    "max_temp": 29.0,
    "max_humidity": 89.0
  },
  {
    "reading_date": "2025-05-15",
    "temp_0900": 25.8,
    "humidity_0900": 66.0,
    "temp_1530": 36.0,
    "humidity_1530": 56.0,
    "min_temp": 32.4,
    "min_humidity": 60.0,
    "max_temp": 33.2,
    "max_humidity": 74.0
  },
  {
    "reading_date": "2025-05-16",
    "temp_0900": 32.4,
    "humidity_0900": 86.0,
    "temp_1530": 34.6,
    "humidity_1530": 71.0,
    "min_temp": 33.6,
    "min_humidity": 70.0,
    "max_temp": 34.6,
    "max_humidity": 73.0
  },
  {
    "reading_date": "2025-05-17",
    "temp_0900": 36.2,
    "humidity_0900": 81.0,
    "temp_1530": 22.1,
    "humidity_1530": 66.0,
    "min_temp": 34.2,
    "min_humidity": 75.0,
    "max_temp": 36.6,
    "max_humidity": 69.0
  },
  {
    "reading_date": "2025-05-18",
    "temp_0900": 22.3,
    "humidity_0900": 77.0,
    "temp_1530": 30.6,
    "humidity_1530": 51.0,
    "min_temp": 32.1,
    "min_humidity": 45.0,
    "max_temp": 30.2,
    "max_humidity": 83.0
  },
  {
    "reading_date": "2025-05-19",
    "temp_0900": 26.3,
    "humidity_0900": 86.0,
    "temp_1530": 34.2,
    "humidity_1530": 60.0,
    "min_temp": 31.3,
    "min_humidity": 65.0,
    "max_temp": 35.8,
    "max_humidity": 86.0
  },
  {
    "reading_date": "2025-05-20",
    "temp_0900": 29.1,
    "humidity_0900": 54.0,
    "temp_1530": 30.2,
    "humidity_1530": 65.0,
    "min_temp": 24.2,
    "min_humidity": 78.0,
    "max_temp": 31.2,
    "max_humidity": 67.0
  },
  {
    "reading_date": "2025-05-21",
    "temp_0900": 34.2,
    "humidity_0900": 76.0,
    "temp_1530": 28.6,
    "humidity_1530": 78.0,
    "min_temp": 21.1,
    "min_humidity": 69.0,
    "max_temp": 25.7,
    "max_humidity": 77.0
  },
  {
    "reading_date": "2025-05-22",
    "temp_0900": 36.3,
    "humidity_0900": 62.0,
    "temp_1530": 29.5,
    "humidity_1530": 86.0,
    "min_temp": 29.6,
    "min_humidity": 77.0,
    "max_temp": 23.3,
    "max_humidity": 55.0
  },
  {
    "reading_date": "2025-05-23",
    "temp_0900": 29.6,
    "humidity_0900": 43.0,
    "temp_1530": 37.3,
    "humidity_1530": 48.0,
    "min_temp": 25.4,
    "min_humidity": 81.0,
    "max_temp": 31.2,
    "max_humidity": 54.0
  },
  {
    "reading_date": "2025-05-24",
    "temp_0900": 20.5,
    "humidity_0900": 70.0,
    "temp_1530": 32.5,
    "humidity_1530": 59.0,
    "min_temp": 27.6,
    "min_humidity": 82.0,
    "max_temp": 25.4,
    "max_humidity": 70.0
  },
  {
    "reading_date": "2025-05-25",
    "temp_0900": 26.5,
    "humidity_0900": 73.0,
    "temp_1530": 34.2,
    "humidity_1530": 65.0,
    "min_temp": 28.2,
    "min_humidity": 93.0,
    "max_temp": 28.1,
    "max_humidity": 61.0
  },
  {
    "reading_date": "2025-05-26",
    "temp_0900": 29.1,
    "humidity_0900": 84.0,
    "temp_1530": 29.6,
    "humidity_1530": 80.0,
    "min_temp": 23.2,
    "min_humidity": 86.0,
    "max_temp": 27.7,
    "max_humidity": 89.0
  },
  {
    "reading_date": "2025-05-27",
    "temp_0900": 20.5,
    "humidity_0900": 90.0,
    "temp_1530": 30.2,
    "humidity_1530": 83.0,
    "min_temp": 20.5,
    "min_humidity": 69.0,
    "max_temp": 29.6,
    "max_humidity": 90.0
  },
  {
    "reading_date": "2025-05-28",
    "temp_0900": 32.3,
    "humidity_0900": 86.0,
    "temp_1530": 26.5,
    "humidity_1530": 49.0,
    "min_temp": 34.1,
    "min_humidity": 55.0,
    "max_temp": 30.1,
    "max_humidity": 92.0
  },
  {
    "reading_date": "2025-05-29",
    "temp_0900": 36.4,
    "humidity_0900": 84.0,
    "temp_1530": 21.3,
    "humidity_1530": 74.0,
    "min_temp": 30.2,
    "min_humidity": 59.0,
    "max_temp": 36.2,
    "max_humidity": 73.0
  },
  {
    "reading_date": "2025-05-30",
    "temp_0900": 34.5,
    "humidity_0900": 77.0,
    "temp_1530": 27.8,
    "humidity_1530": 90.0,
    "min_temp": 24.6,
    "min_humidity": 62.0,
    "max_temp": 33.4,
    "max_humidity": 78.0
  },
  {
    "reading_date": "2025-05-31",
    "temp_0900": 26.8,
    "humidity_0900": 62.0,
    "temp_1530": 29.2,
    "humidity_1530": 80.0,
    "min_temp": 23.9,
    "min_humidity": 58.0,
    "max_temp": 32.1,
    "max_humidity": 74.0
  },
  {
    "reading_date": "2025-06-01",
    "temp_0900": 24.5,
    "humidity_0900": 76.0,
    "temp_1530": 33.2,
    "humidity_1530": 74.0,
    "min_temp": 33.2,
    "min_humidity": 75.0,
    "max_temp": 34.2,
    "max_humidity": 80.0
  },
  {
    "reading_date": "2025-06-02",
    "temp_0900": 23.4,
    "humidity_0900": 60.0,
    "temp_1530": 36.4,
    "humidity_1530": 56.0,
    "min_temp": 22.6,
    "min_humidity": 80.0,
    "max_temp": 33.1,
    "max_humidity": 86.0
  },
  {
    "reading_date": "2025-06-03",
    "temp_0900": 21.5,
    "humidity_0900": 54.0,
    "temp_1530": 32.1,
    "humidity_1530": 50.0,
    "min_temp": 30.1,
    "min_humidity": 84.0,
    "max_temp": 29.1,
    "max_humidity": 80.0
  },
  {
    "reading_date": "2025-06-04",
    "temp_0900": 26.3,
    "humidity_0900": 71.0,
    "temp_1530": 35.3,
    "humidity_1530": 86.0,
    "min_temp": 33.4,
    "min_humidity": 76.0,
    "max_temp": 27.9,
    "max_humidity": 69.0
  },
  {
    "reading_date": "2025-06-05",
    "temp_0900": 22.1,
    "humidity_0900": 55.0,
    "temp_1530": 31.4,
    "humidity_1530": 55.0,
    "min_temp": 29.6,
    "min_humidity": 80.0,
    "max_temp": 24.2,
    "max_humidity": 73.0
  },
  {
    "reading_date": "2025-06-06",
    "temp_0900": 27.8,
    "humidity_0900": 46.0,
    "temp_1530": 35.2,
    "humidity_1530": 83.0,
    "min_temp": 28.4,
    "min_humidity": 81.0,
    "max_temp": 23.4,
    "max_humidity": 76.0
  },
  {
    "reading_date": "2025-06-07",
    "temp_0900": 36.4,
    "humidity_0900": 50.0,
    "temp_1530": 32.3,
    "humidity_1530": 74.0,
    "min_temp": 27.6,
    "min_humidity": 73.0,
    "max_temp": 25.6,
    "max_humidity": 85.0
  },
  {
    "reading_date": "2025-06-08",
    "temp_0900": 33.4,
    "humidity_0900": 51.0,
    "temp_1530": 31.6,
    "humidity_1530": 62.0,
    "min_temp": 22.4,
    "min_humidity": 76.0,
    "max_temp": 28.4,
    "max_humidity": 90.0
  },
  {
    "reading_date": "2025-06-09",
    "temp_0900": 32.6,
    "humidity_0900": 69.0,
    "temp_1530": 30.2,
    "humidity_1530": 69.0,
    "min_temp": 33.5,
    "min_humidity": 80.0,
    "max_temp": 23.2,
    "max_humidity": 69.0
  },
  {
    "reading_date": "2025-06-10",
    "temp_0900": 37.3,
    "humidity_0900": 76.0,
    "temp_1530": 32.1,
    "humidity_1530": 69.0,
    "min_temp": 30.1,
    "min_humidity": 86.0,
    "max_temp": 33.1,
    "max_humidity": 65.0
  },
  {
    "reading_date": "2025-06-11",
    "temp_0900": 30.2,
    "humidity_0900": 70.0,
    "temp_1530": 29.6,
    "humidity_1530": 73.0,
    "min_temp": 23.2,
    "min_humidity": 89.0,
    "max_temp": 36.2,
    "max_humidity": 76.0
  },
  {
    "reading_date": "2025-06-12",
    "temp_0900": 24.6,
    "humidity_0900": 65.0,
    "temp_1530": 24.5,
    "humidity_1530": 72.0,
    "min_temp": 22.1,
    "min_humidity": 66.0,
    "max_temp": 28.0,
    "max_humidity": 84.0
  },
  {
    "reading_date": "2025-06-13",
    "temp_0900": 23.7,
    "humidity_0900": 80.0,
    "temp_1530": 23.2,
    "humidity_1530": 61.0,
    "min_temp": 25.5,
    "min_humidity": 59.0,
    "max_temp": 27.0,
    "max_humidity": 93.0
  },
  {
    "reading_date": "2025-06-14",
    "temp_0900": 21.4,
    "humidity_0900": 66.0,
    "temp_1530": 35.0,
    "humidity_1530": 75.0,
    "min_temp": 22.1,
    "min_humidity": 54.0,
    "max_temp": 29.0,
    "max_humidity": 89.0
  },
  {
    "reading_date": "2025-06-15",
    "temp_0900": 25.8,
    "humidity_0900": 55.0,
    "temp_1530": 36.0,
    "humidity_1530": 75.0,
    "min_temp": 32.4,
    "min_humidity": 60.0,
    "max_temp": 33.2,
    "max_humidity": 74.0
  },
  {
    "reading_date": "2025-06-16",
    "temp_0900": 32.4,
    "humidity_0900": 86.0,
    "temp_1530": 34.6,
    "humidity_1530": 71.0,
    "min_temp": 33.6,
    "min_humidity": 70.0,
    "max_temp": 34.6,
    "max_humidity": 73.0
  },
  {
    "reading_date": "2025-06-17",
    "temp_0900": 36.2,
    "humidity_0900": 81.0,
    "temp_1530": 22.1,
    "humidity_1530": 66.0,
    "min_temp": 34.2,
    "min_humidity": 75.0,
    "max_temp": 36.6,
    "max_humidity": 69.0
  },
  {
    "reading_date": "2025-06-18",
    "temp_0900": 22.3,
    "humidity_0900": 77.0,
    "temp_1530": 30.6,
    "humidity_1530": 51.0,
    "min_temp": 32.1,
    "min_humidity": 45.0,
    "max_temp": 30.2,
    "max_humidity": 83.0
  },
  {
    "reading_date": "2025-06-19",
    "temp_0900": 26.3,
    "humidity_0900": 86.0,
    "temp_1530": 34.2,
    "humidity_1530": 60.0,
    "min_temp": 31.3,
    "min_humidity": 65.0,
    "max_temp": 35.8,
    "max_humidity": 86.0
  },
  {
    "reading_date": "2025-06-20",
    "temp_0900": 29.1,
    "humidity_0900": 54.0,
    "temp_1530": 30.2,
    "humidity_1530": 65.0,
    "min_temp": 24.2,
    "min_humidity": 78.0,
    "max_temp": 31.2,
    "max_humidity": 67.0
  },
  {
    "reading_date": "2025-06-21",
    "temp_0900": 34.2,
    "humidity_0900": 76.0,
    "temp_1530": 28.6,
    "humidity_1530": 78.0,
    "min_temp": 21.1,
    "min_humidity": 69.0,
    "max_temp": 25.7,
    "max_humidity": 77.0
  },
  {
    "reading_date": "2025-06-22",
    "temp_0900": 36.3,
    "humidity_0900": 62.0,
    "temp_1530": 29.5,
    "humidity_1530": 86.0,
    "min_temp": 29.6,
    "min_humidity": 77.0,
    "max_temp": 23.3,
    "max_humidity": 55.0
  },
  {
    "reading_date": "2025-06-23",
    "temp_0900": 29.6,
    "humidity_0900": 68.0,
    "temp_1530": 37.3,
    "humidity_1530": 48.0,
    "min_temp": 25.4,
    "min_humidity": 81.0,
    "max_temp": 31.2,
    "max_humidity": 54.0
  },
  {
    "reading_date": "2025-06-24",
    "temp_0900": 20.5,
    "humidity_0900": 70.0,
    "temp_1530": 32.5,
    "humidity_1530": 76.0,
    "min_temp": 27.6,
    "min_humidity": 82.0,
    "max_temp": 25.4,
    "max_humidity": 70.0
  },
  {
    "reading_date": "2025-06-25",
    "temp_0900": 26.5,
    "humidity_0900": 73.0,
    "temp_1530": 34.2,
    "humidity_1530": 65.0,
    "min_temp": 28.2,
    "min_humidity": 93.0,
    "max_temp": 28.1,
    "max_humidity": 61.0
  },
  {
    "reading_date": "2025-06-26",
    "temp_0900": 29.1,
    "humidity_0900": 84.0,
    "temp_1530": 29.6,
    "humidity_1530": 80.0,
    "min_temp": 23.2,
    "min_humidity": 86.0,
    "max_temp": 27.7,
    "max_humidity": 89.0
  },
  {
    "reading_date": "2025-06-27",
    "temp_0900": 20.5,
    "humidity_0900": 78.0,
    "temp_1530": 30.2,
    "humidity_1530": 83.0,
    "min_temp": 20.5,
    "min_humidity": 69.0,
    "max_temp": 29.6,
    "max_humidity": 90.0
  },
  {
    "reading_date": "2025-06-28",
    "temp_0900": 32.3,
    "humidity_0900": 86.0,
    "temp_1530": 26.5,
    "humidity_1530": 49.0,
    "min_temp": 34.1,
    "min_humidity": 55.0,
    "max_temp": 30.1,
    "max_humidity": 92.0
  },
  {
    "reading_date": "2025-06-29",
    "temp_0900": 36.4,
    "humidity_0900": 84.0,
    "temp_1530": 21.3,
    "humidity_1530": 74.0,
    "min_temp": 30.2,
    "min_humidity": 59.0,
    "max_temp": 36.2,
    "max_humidity": 73.0
  },
  {
    "reading_date": "2025-06-30",
    "temp_0900": 34.5,
    "humidity_0900": 77.0,
    "temp_1530": 27.8,
    "humidity_1530": 90.0,
    "min_temp": 24.6,
    "min_humidity": 62.0,
    "max_temp": 33.4,
    "max_humidity": 78.0
  },
  {
    "reading_date": "2025-07-01",
    "temp_0900": 27.4,
    "humidity_0900": 81.0,
    "temp_1530": 30.6,
    "humidity_1530": 85.0,
    "min_temp": 21.1,
    "min_humidity": 22.0,
    "max_temp": 36.6,
    "max_humidity": 86.0
  },
  {
    "reading_date": "2025-07-02",
    "temp_0900": 26.0,
    "humidity_0900": 70.0,
    "temp_1530": 32.5,
    "humidity_1530": 69.0,
    "min_temp": 24.0,
    "min_humidity": 61.0,
    "max_temp": 32.8,
    "max_humidity": 83.0
  },
  {
    "reading_date": "2025-07-03",
    "temp_0900": 24.9,
    "humidity_0900": 85.0,
    "temp_1530": 36.3,
    "humidity_1530": 63.0,
    "min_temp": 26.2,
    "min_humidity": 49.0,
    "max_temp": 30.9,
    "max_humidity": 84.0
  },
  {
    "reading_date": "2025-07-04",
    "temp_0900": 25.6,
    "humidity_0900": 64.0,
    "temp_1530": 28.1,
    "humidity_1530": 54.0,
    "min_temp": 23.8,
    "min_humidity": 46.0,
    "max_temp": 33.6,
    "max_humidity": 80.0
  },
  {
    "reading_date": "2025-07-05",
    "temp_0900": 23.5,
    "humidity_0900": 75.0,
    "temp_1530": 35.2,
    "humidity_1530": 66.0,
    "min_temp": 21.1,
    "min_humidity": 50.0,
    "max_temp": 33.6,
    "max_humidity": 86.0
  },
  {
    "reading_date": "2025-07-06",
    "temp_0900": 24.0,
    "humidity_0900": 86.0,
    "temp_1530": 33.5,
    "humidity_1530": 70.0,
    "min_temp": 25.3,
    "min_humidity": 72.0,
    "max_temp": 36.4,
    "max_humidity": 80.0
  },
  {
    "reading_date": "2025-07-07",
    "temp_0900": 26.3,
    "humidity_0900": 76.0,
    "temp_1530": 32.2,
    "humidity_1530": 74.0,
    "min_temp": 27.2,
    "min_humidity": 68.0,
    "max_temp": 34.2,
    "max_humidity": 82.0
  },
  {
    "reading_date": "2025-07-08",
    "temp_0900": 21.2,
    "humidity_0900": 77.0,
    "temp_1530": 30.4,
    "humidity_1530": 82.0,
    "min_temp": 24.5,
    "min_humidity": 73.0,
    "max_temp": 29.4,
    "max_humidity": 83.0
  },
  {
    "reading_date": "2025-07-09",
    "temp_0900": 22.4,
    "humidity_0900": 80.0,
    "temp_1530": 29.6,
    "humidity_1530": 82.0,
    "min_temp": 25.6,
    "min_humidity": 45.0,
    "max_temp": 28.6,
    "max_humidity": 76.0
  },
  {
    "reading_date": "2025-07-10",
    "temp_0900": 24.7,
    "humidity_0900": 64.0,
    "temp_1530": 28.0,
    "humidity_1530": 70.0,
    "min_temp": 29.4,
    "min_humidity": 52.0,
    "max_temp": 30.2,
    "max_humidity": 89.0
  },
  {
    "reading_date": "2025-07-11",
    "temp_0900": 27.2,
    "humidity_0900": 61.0,
    "temp_1530": 27.7,
    "humidity_1530": 60.0,
    "min_temp": 30.2,
    "min_humidity": 59.0,
    "max_temp": 35.3,
    "max_humidity": 69.0
  },
  {
    "reading_date": "2025-07-12",
    "temp_0900": 26.2,
    "humidity_0900": 59.0,
    "temp_1530": 29.1,
    "humidity_1530": 65.0,
    "min_temp": 36.2,
    "min_humidity": 64.1,
    "max_temp": 33.6,
    "max_humidity": 79.0
  },
  {
    "reading_date": "2025-07-13",
    "temp_0900": 25.6,
    "humidity_0900": 66.0,
    "temp_1530": 26.5,
    "humidity_1530": 72.0,
    "min_temp": 34.3,
    "min_humidity": 63.2,
    "max_temp": 34.2,
    "max_humidity": 69.0
  },
  {
    "reading_date": "2025-07-14",
    "temp_0900": 28.1,
    "humidity_0900": 69.0,
    "temp_1530": 28.5,
    "humidity_1530": 62.0,
    "min_temp": 24.2,
    "min_humidity": 70.0,
    "max_temp": 31.8,
    "max_humidity": 90.0
  },
  {
    "reading_date": "2025-07-15",
    "temp_0900": 27.4,
    "humidity_0900": 72.0,
    "temp_1530": 33.2,
    "humidity_1530": 83.0,
    "min_temp": 23.1,
    "min_humidity": 32.0,
    "max_temp": 27.6,
    "max_humidity": 81.0
  },
  {
    "reading_date": "2025-07-16",
    "temp_0900": 23.6,
    "humidity_0900": 80.0,
    "temp_1530": 34.1,
    "humidity_1530": 66.0,
    "min_temp": 22.1,
    "min_humidity": 22.0,
    "max_temp": 30.9,
    "max_humidity": 83.0
  },
  {
    "reading_date": "2025-07-17",
    "temp_0900": 24.2,
    "humidity_0900": 83.0,
    "temp_1530": 35.1,
    "humidity_1530": 45.0,
    "min_temp": 21.1,
    "min_humidity": 22.0,
    "max_temp": 29.6,
    "max_humidity": 81.0
  },
  {
    "reading_date": "2025-07-18",
    "temp_0900": 25.4,
    "humidity_0900": 62.0,
    "temp_1530": 27.4,
    "humidity_1530": 30.0,
    "min_temp": 22.0,
    "min_humidity": 34.2,
    "max_temp": 31.3,
    "max_humidity": 66.0
  },
  {
    "reading_date": "2025-07-19",
    "temp_0900": 23.5,
    "humidity_0900": 65.0,
    "temp_1530": 31.2,
    "humidity_1530": 23.0,
    "min_temp": 22.0,
    "min_humidity": 33.6,
    "max_temp": 29.3,
    "max_humidity": 79.0
  },
  {
    "reading_date": "2025-07-20",
    "temp_0900": 24.6,
    "humidity_0900": 70.0,
    "temp_1530": 35.8,
    "humidity_1530": 23.2,
    "min_temp": 22.0,
    "min_humidity": 34.2,
    "max_temp": 34.0,
    "max_humidity": 65.0
  },
  {
    "reading_date": "2025-07-21",
    "temp_0900": 24.9,
    "humidity_0900": 73.0,
    "temp_1530": 26.6,
    "humidity_1530": 22.1,
    "min_temp": 22.0,
    "min_humidity": 36.0,
    "max_temp": 33.6,
    "max_humidity": 77.0
  },
  {
    "reading_date": "2025-07-22",
    "temp_0900": 26.2,
    "humidity_0900": 89.0,
    "temp_1530": 28.2,
    "humidity_1530": 60.0,
    "min_temp": 21.1,
    "min_humidity": 75.4,
    "max_temp": 28.4,
    "max_humidity": 77.0
  },
  {
    "reading_date": "2025-07-23",
    "temp_0900": 23.2,
    "humidity_0900": 68.0,
    "temp_1530": 37.3,
    "humidity_1530": 56.0,
    "min_temp": 22.1,
    "min_humidity": 66.3,
    "max_temp": 29.6,
    "max_humidity": 76.0
  },
  {
    "reading_date": "2025-07-24",
    "temp_0900": 25.5,
    "humidity_0900": 65.0,
    "temp_1530": 32.5,
    "humidity_1530": 75.0,
    "min_temp": 25.6,
    "min_humidity": 76.0,
    "max_temp": 34.2,
    "max_humidity": 80.0
  },
  {
    "reading_date": "2025-07-25",
    "temp_0900": 22.2,
    "humidity_0900": 87.0,
    "temp_1530": 34.2,
    "humidity_1530": 70.0,
    "min_temp": 36.4,
    "min_humidity": 78.0,
    "max_temp": 34.6,
    "max_humidity": 86.0
  },
  {
    "reading_date": "2025-07-26",
    "temp_0900": 26.0,
    "humidity_0900": 64.0,
    "temp_1530": 29.6,
    "humidity_1530": 78.0,
    "min_temp": 33.4,
    "min_humidity": 71.0,
    "max_temp": 36.6,
    "max_humidity": 83.0
  },
  {
    "reading_date": "2025-07-27",
    "temp_0900": 24.3,
    "humidity_0900": 86.0,
    "temp_1530": 30.2,
    "humidity_1530": 80.0,
    "min_temp": 32.6,
    "min_humidity": 69.0,
    "max_temp": 33.4,
    "max_humidity": 84.0
  },
  {
    "reading_date": "2025-07-28",
    "temp_0900": 28.1,
    "humidity_0900": 66.0,
    "temp_1530": 26.5,
    "humidity_1530": 84.0,
    "min_temp": 25.7,
    "min_humidity": 53.0,
    "max_temp": 32.6,
    "max_humidity": 76.0
  },
  {
    "reading_date": "2025-07-29",
    "temp_0900": 29.2,
    "humidity_0900": 69.0,
    "temp_1530": 21.3,
    "humidity_1530": 69.0,
    "min_temp": 33.2,
    "min_humidity": 46.0,
    "max_temp": 31.9,
    "max_humidity": 77.0
  },
  {
    "reading_date": "2025-07-30",
    "temp_0900": 27.2,
    "humidity_0900": 64.0,
    "temp_1530": 27.8,
    "humidity_1530": 72.0,
    "min_temp": 26.5,
    "min_humidity": 64.5,
    "max_temp": 30.2,
    "max_humidity": 85.0
  },
  {
    "reading_date": "2025-07-31",
    "temp_0900": 26.8,
    "humidity_0900": 62.0,
    "temp_1530": 29.2,
    "humidity_1530": 80.0,
    "min_temp": 23.9,
    "min_humidity": 58.0,
    "max_temp": 32.1,
    "max_humidity": 74.0
  },
  {
    "reading_date": "2025-08-01",
    "temp_0900": 25.4,
    "humidity_0900": 59.0,
    "temp_1530": 25.4,
    "humidity_1530": 62.0,
    "min_temp": 29.2,
    "min_humidity": 74.0,
    "max_temp": 27.6,
    "max_humidity": 68.0
  },
  {
    "reading_date": "2025-08-02",
    "temp_0900": 23.9,
    "humidity_0900": 70.0,
    "temp_1530": 28.3,
    "humidity_1530": 70.0,
    "min_temp": 27.6,
    "min_humidity": 69.0,
    "max_temp": 26.7,
    "max_humidity": 76.0
  },
  {
    "reading_date": "2025-08-03",
    "temp_0900": 28.7,
    "humidity_0900": 56.0,
    "temp_1530": 29.0,
    "humidity_1530": 79.0,
    "min_temp": 28.4,
    "min_humidity": 67.0,
    "max_temp": 29.9,
    "max_humidity": 78.0
  },
  {
    "reading_date": "2025-08-04",
    "temp_0900": 25.7,
    "humidity_0900": 66.0,
    "temp_1530": 25.8,
    "humidity_1530": 65.0,
    "min_temp": 27.9,
    "min_humidity": 74.0,
    "max_temp": 24.8,
    "max_humidity": 77.0
  },
  {
    "reading_date": "2025-08-05",
    "temp_0900": 25.3,
    "humidity_0900": 58.0,
    "temp_1530": 25.3,
    "humidity_1530": 63.0,
    "min_temp": 29.3,
    "min_humidity": 76.0,
    "max_temp": 29.4,
    "max_humidity": 79.0
  },
  {
    "reading_date": "2025-08-06",
    "temp_0900": 24.4,
    "humidity_0900": 53.0,
    "temp_1530": 27.1,
    "humidity_1530": 63.0,
    "min_temp": 28.9,
    "min_humidity": 80.0,
    "max_temp": 27.1,
    "max_humidity": 67.0
  },
  {
    "reading_date": "2025-08-07",
    "temp_0900": 23.8,
    "humidity_0900": 60.0,
    "temp_1530": 25.5,
    "humidity_1530": 50.0,
    "min_temp": 24.8,
    "min_humidity": 58.0,
    "max_temp": 29.1,
    "max_humidity": 78.0
  },
  {
    "reading_date": "2025-08-08",
    "temp_0900": 25.6,
    "humidity_0900": 78.0,
    "temp_1530": 25.3,
    "humidity_1530": 69.0,
    "min_temp": 25.8,
    "min_humidity": 50.0,
    "max_temp": 27.8,
    "max_humidity": 75.0
  },
  {
    "reading_date": "2025-08-09",
    "temp_0900": 30.9,
    "humidity_0900": 80.0,
    "temp_1530": 23.5,
    "humidity_1530": 70.0,
    "min_temp": 29.0,
    "min_humidity": 70.0,
    "max_temp": 28.9,
    "max_humidity": 80.0
  },
  {
    "reading_date": "2025-08-10",
    "temp_0900": 25.6,
    "humidity_0900": 90.0,
    "temp_1530": 29.0,
    "humidity_1530": 79.0,
    "min_temp": 27.5,
    "min_humidity": 75.0,
    "max_temp": 24.5,
    "max_humidity": 70.0
  },
  {
    "reading_date": "2025-08-11",
    "temp_0900": 25.8,
    "humidity_0900": 79.0,
    "temp_1530": 26.1,
    "humidity_1530": 70.0,
    "min_temp": 26.1,
    "min_humidity": 60.0,
    "max_temp": 25.6,
    "max_humidity": 72.0
  },
  {
    "reading_date": "2025-08-12",
    "temp_0900": 25.5,
    "humidity_0900": 71.0,
    "temp_1530": 27.9,
    "humidity_1530": 62.0,
    "min_temp": 28.6,
    "min_humidity": 80.0,
    "max_temp": 30.1,
    "max_humidity": 50.0
  },
  {
    "reading_date": "2025-08-13",
    "temp_0900": 26.2,
    "humidity_0900": 76.0,
    "temp_1530": 24.1,
    "humidity_1530": 46.0,
    "min_temp": 29.9,
    "min_humidity": 68.0,
    "max_temp": 28.7,
    "max_humidity": 67.0
  },
  {
    "reading_date": "2025-08-14",
    "temp_0900": 29.0,
    "humidity_0900": 74.0,
    "temp_1530": 25.6,
    "humidity_1530": 85.0,
    "min_temp": 24.9,
    "min_humidity": 69.0,
    "max_temp": 29.4,
    "max_humidity": 66.0
  },
  {
    "reading_date": "2025-08-15",
    "temp_0900": 27.5,
    "humidity_0900": 78.0,
    "temp_1530": 25.3,
    "humidity_1530": 61.0,
    "min_temp": 25.9,
    "min_humidity": 58.0,
    "max_temp": 27.4,
    "max_humidity": 79.0
  },
  {
    "reading_date": "2025-08-16",
    "temp_0900": 24.5,
    "humidity_0900": 60.0,
    "temp_1530": 28.6,
    "humidity_1530": 75.0,
    "min_temp": 25.9,
    "min_humidity": 53.0,
    "max_temp": 29.2,
    "max_humidity": 78.0
  },
  {
    "reading_date": "2025-08-17",
    "temp_0900": 22.3,
    "humidity_0900": 70.0,
    "temp_1530": 29.2,
    "humidity_1530": 69.0,
    "min_temp": 24.0,
    "min_humidity": 72.0,
    "max_temp": 28.5,
    "max_humidity": 74.0
  },
  {
    "reading_date": "2025-08-18",
    "temp_0900": 24.9,
    "humidity_0900": 55.0,
    "temp_1530": 27.4,
    "humidity_1530": 73.0,
    "min_temp": 28.0,
    "min_humidity": 68.0,
    "max_temp": 26.6,
    "max_humidity": 79.0
  },
  {
    "reading_date": "2025-08-19",
    "temp_0900": 28.0,
    "humidity_0900": 70.0,
    "temp_1530": 25.4,
    "humidity_1530": 64.0,
    "min_temp": 21.1,
    "min_humidity": 69.0,
    "max_temp": 26.3,
    "max_humidity": 85.0
  },
  {
    "reading_date": "2025-08-20",
    "temp_0900": 24.9,
    "humidity_0900": 90.0,
    "temp_1530": 27.8,
    "humidity_1530": 60.0,
    "min_temp": 21.1,
    "min_humidity": 60.0,
    "max_temp": 30.0,
    "max_humidity": 78.0
  },
  {
    "reading_date": "2025-08-21",
    "temp_0900": 25.1,
    "humidity_0900": 74.0,
    "temp_1530": 29.3,
    "humidity_1530": 78.0,
    "min_temp": 21.1,
    "min_humidity": 22.0,
    "max_temp": 33.6,
    "max_humidity": 86.0
  },
  {
    "reading_date": "2025-08-22",
    "temp_0900": 25.5,
    "humidity_0900": 74.0,
    "temp_1530": 29.3,
    "humidity_1530": 61.0,
    "min_temp": 21.1,
    "min_humidity": 22.0,
    "max_temp": 33.6,
    "max_humidity": 86.0
  },
  {
    "reading_date": "2025-08-23",
    "temp_0900": 24.5,
    "humidity_0900": 72.0,
    "temp_1530": 28.7,
    "humidity_1530": 48.0,
    "min_temp": 21.1,
    "min_humidity": 22.0,
    "max_temp": 33.6,
    "max_humidity": 86.0
  },
  {
    "reading_date": "2025-08-24",
    "temp_0900": 25.5,
    "humidity_0900": 72.0,
    "temp_1530": 29.9,
    "humidity_1530": 68.0,
    "min_temp": 24.6,
    "min_humidity": 22.0,
    "max_temp": 33.6,
    "max_humidity": 86.0
  },
  {
    "reading_date": "2025-08-25",
    "temp_0900": 25.4,
    "humidity_0900": 79.0,
    "temp_1530": 26.5,
    "humidity_1530": 50.0,
    "min_temp": 24.6,
    "min_humidity": 49.0,
    "max_temp": 29.2,
    "max_humidity": 79.0
  },
  {
    "reading_date": "2025-08-26",
    "temp_0900": 24.8,
    "humidity_0900": 53.0,
    "temp_1530": 27.5,
    "humidity_1530": 45.0,
    "min_temp": 24.4,
    "min_humidity": 44.0,
    "max_temp": 27.9,
    "max_humidity": 66.0
  },
  {
    "reading_date": "2025-08-27",
    "temp_0900": 25.6,
    "humidity_0900": 50.0,
    "temp_1530": 27.7,
    "humidity_1530": 43.0,
    "min_temp": 24.7,
    "min_humidity": 48.0,
    "max_temp": 28.3,
    "max_humidity": 70.0
  },
  {
    "reading_date": "2025-08-28",
    "temp_0900": 26.6,
    "humidity_0900": 66.0,
    "temp_1530": 27.5,
    "humidity_1530": 47.0,
    "min_temp": 24.6,
    "min_humidity": 49.0,
    "max_temp": 27.3,
    "max_humidity": 73.0
  },
  {
    "reading_date": "2025-08-29",
    "temp_0900": 26.8,
    "humidity_0900": 70.0,
    "temp_1530": 26.5,
    "humidity_1530": 80.0,
    "min_temp": 23.9,
    "min_humidity": 58.0,
    "max_temp": 28.4,
    "max_humidity": 78.0
  },
  {
    "reading_date": "2025-08-30",
    "temp_0900": 27.3,
    "humidity_0900": 79.0,
    "temp_1530": 26.4,
    "humidity_1530": 46.0,
    "min_temp": 23.5,
    "min_humidity": 68.0,
    "max_temp": 28.4,
    "max_humidity": 78.0
  },
  {
    "reading_date": "2025-08-31",
    "temp_0900": 28.3,
    "humidity_0900": 69.0,
    "temp_1530": 25.5,
    "humidity_1530": 70.0,
    "min_temp": 25.2,
    "min_humidity": 78.0,
    "max_temp": 28.4,
    "max_humidity": 78.0
  },
  {
    "reading_date": "2025-09-01",
    "temp_0900": 27.5,
    "humidity_0900": 60.0,
    "temp_1530": 25.4,
    "humidity_1530": 70.0,
    "min_temp": 29.2,
    "min_humidity": 74.0,
    "max_temp": 27.6,
    "max_humidity": 70.0
  },
  {
    "reading_date": "2025-09-02",
    "temp_0900": 25.0,
    "humidity_0900": 72.0,
    "temp_1530": 28.3,
    "humidity_1530": 70.0,
    "min_temp": 27.6,
    "min_humidity": 69.0,
    "max_temp": 26.7,
    "max_humidity": 76.0
  },
  {
    "reading_date": "2025-09-03",
    "temp_0900": 28.4,
    "humidity_0900": 56.0,
    "temp_1530": 29.0,
    "humidity_1530": 79.0,
    "min_temp": 28.4,
    "min_humidity": 67.0,
    "max_temp": 29.9,
    "max_humidity": 78.0
  },
  {
    "reading_date": "2025-09-04",
    "temp_0900": 26.3,
    "humidity_0900": 66.0,
    "temp_1530": 25.3,
    "humidity_1530": 65.0,
    "min_temp": 27.9,
    "min_humidity": 74.0,
    "max_temp": 24.8,
    "max_humidity": 77.0
  },
  {
    "reading_date": "2025-09-05",
    "temp_0900": 27.2,
    "humidity_0900": 60.0,
    "temp_1530": 25.3,
    "humidity_1530": 63.0,
    "min_temp": 29.3,
    "min_humidity": 76.0,
    "max_temp": 29.4,
    "max_humidity": 74.0
  },
  {
    "reading_date": "2025-09-06",
    "temp_0900": 25.0,
    "humidity_0900": 59.0,
    "temp_1530": 27.1,
    "humidity_1530": 63.0,
    "min_temp": 28.9,
    "min_humidity": 80.0,
    "max_temp": 27.1,
    "max_humidity": 67.0
  },
  {
    "reading_date": "2025-09-07",
    "temp_0900": 26.0,
    "humidity_0900": 85.0,
    "temp_1530": 25.5,
    "humidity_1530": 50.0,
    "min_temp": 24.8,
    "min_humidity": 67.0,
    "max_temp": 29.1,
    "max_humidity": 79.0
  },
  {
    "reading_date": "2025-09-08",
    "temp_0900": 25.6,
    "humidity_0900": 78.0,
    "temp_1530": 25.2,
    "humidity_1530": 69.0,
    "min_temp": 25.8,
    "min_humidity": 50.0,
    "max_temp": 27.8,
    "max_humidity": 75.0
  },
  {
    "reading_date": "2025-09-09",
    "temp_0900": 30.9,
    "humidity_0900": 80.0,
    "temp_1530": 23.5,
    "humidity_1530": 70.0,
    "min_temp": 29.0,
    "min_humidity": 70.0,
    "max_temp": 28.9,
    "max_humidity": 80.0
  },
  {
    "reading_date": "2025-09-10",
    "temp_0900": 25.6,
    "humidity_0900": 90.0,
    "temp_1530": 29.0,
    "humidity_1530": 79.0,
    "min_temp": 27.5,
    "min_humidity": 80.0,
    "max_temp": 24.5,
    "max_humidity": 70.0
  },
  {
    "reading_date": "2025-09-11",
    "temp_0900": 25.8,
    "humidity_0900": 75.0,
    "temp_1530": 26.1,
    "humidity_1530": 70.0,
    "min_temp": 26.1,
    "min_humidity": 60.0,
    "max_temp": 25.6,
    "max_humidity": 72.0
  },
  {
    "reading_date": "2025-09-12",
    "temp_0900": 27.3,
    "humidity_0900": 78.0,
    "temp_1530": 29.4,
    "humidity_1530": 75.0,
    "min_temp": 28.2,
    "min_humidity": 83.0,
    "max_temp": 30.1,
    "max_humidity": 85.0
  },
  {
    "reading_date": "2025-09-13",
    "temp_0900": 26.2,
    "humidity_0900": 76.0,
    "temp_1530": 24.1,
    "humidity_1530": 46.0,
    "min_temp": 29.9,
    "min_humidity": 70.0,
    "max_temp": 28.7,
    "max_humidity": 67.0
  },
  {
    "reading_date": "2025-09-14",
    "temp_0900": 30.2,
    "humidity_0900": 67.0,
    "temp_1530": 27.2,
    "humidity_1530": 85.0,
    "min_temp": 24.9,
    "min_humidity": 69.0,
    "max_temp": 29.4,
    "max_humidity": 66.0
  },
  {
    "reading_date": "2025-09-15",
    "temp_0900": 28.1,
    "humidity_0900": 80.0,
    "temp_1530": 25.3,
    "humidity_1530": 61.0,
    "min_temp": 25.9,
    "min_humidity": 58.0,
    "max_temp": 27.4,
    "max_humidity": 79.0
  },
  {
    "reading_date": "2025-09-16",
    "temp_0900": 25.4,
    "humidity_0900": 66.0,
    "temp_1530": 28.6,
    "humidity_1530": 75.0,
    "min_temp": 25.9,
    "min_humidity": 53.0,
    "max_temp": 29.2,
    "max_humidity": 78.0
  },
  {
    "reading_date": "2025-09-17",
    "temp_0900": 22.3,
    "humidity_0900": 70.0,
    "temp_1530": 29.2,
    "humidity_1530": 69.0,
    "min_temp": 24.0,
    "min_humidity": 72.0,
    "max_temp": 28.5,
    "max_humidity": 74.0
  },
  {
    "reading_date": "2025-09-18",
    "temp_0900": 24.9,
    "humidity_0900": 61.0,
    "temp_1530": 27.4,
    "humidity_1530": 73.0,
    "min_temp": 28.0,
    "min_humidity": 68.0,
    "max_temp": 26.6,
    "max_humidity": 79.0
  },
  {
    "reading_date": "2025-09-19",
    "temp_0900": 28.0,
    "humidity_0900": 72.0,
    "temp_1530": 25.4,
    "humidity_1530": 64.0,
    "min_temp": 21.1,
    "min_humidity": 69.0,
    "max_temp": 26.3,
    "max_humidity": 85.0
  },
  {
    "reading_date": "2025-09-20",
    "temp_0900": 24.9,
    "humidity_0900": 90.0,
    "temp_1530": 27.8,
    "humidity_1530": 60.0,
    "min_temp": 21.1,
    "min_humidity": 60.0,
    "max_temp": 30.0,
    "max_humidity": 78.0
  },
  {
    "reading_date": "2025-09-21",
    "temp_0900": 28.0,
    "humidity_0900": 73.0,
    "temp_1530": 27.3,
    "humidity_1530": 78.0,
    "min_temp": 21.1,
    "min_humidity": 22.0,
    "max_temp": 33.6,
    "max_humidity": 86.0
  },
  {
    "reading_date": "2025-09-22",
    "temp_0900": 25.5,
    "humidity_0900": 74.0,
    "temp_1530": 29.3,
    "humidity_1530": 61.0,
    "min_temp": 21.1,
    "min_humidity": 22.0,
    "max_temp": 33.6,
    "max_humidity": 86.0
  },
  {
    "reading_date": "2025-09-23",
    "temp_0900": 27.0,
    "humidity_0900": 71.0,
    "temp_1530": 26.3,
    "humidity_1530": 67.0,
    "min_temp": 21.1,
    "min_humidity": 22.0,
    "max_temp": 27.5,
    "max_humidity": 78.0
  },
  {
    "reading_date": "2025-09-24",
    "temp_0900": 28.0,
    "humidity_0900": 72.0,
    "temp_1530": 29.9,
    "humidity_1530": 68.0,
    "min_temp": 24.6,
    "min_humidity": 22.0,
    "max_temp": 33.6,
    "max_humidity": 86.0
  },
  {
    "reading_date": "2025-09-25",
    "temp_0900": 25.4,
    "humidity_0900": 79.0,
    "temp_1530": 26.5,
    "humidity_1530": 50.0,
    "min_temp": 24.6,
    "min_humidity": 49.0,
    "max_temp": 29.2,
    "max_humidity": 79.0
  },
  {
    "reading_date": "2025-09-26",
    "temp_0900": 27.0,
    "humidity_0900": 69.0,
    "temp_1530": 27.5,
    "humidity_1530": 45.0,
    "min_temp": 24.4,
    "min_humidity": 44.0,
    "max_temp": 27.9,
    "max_humidity": 66.0
  },
  {
    "reading_date": "2025-09-27",
    "temp_0900": 25.6,
    "humidity_0900": 68.0,
    "temp_1530": 27.7,
    "humidity_1530": 43.0,
    "min_temp": 24.7,
    "min_humidity": 48.0,
    "max_temp": 28.3,
    "max_humidity": 70.0
  },
  {
    "reading_date": "2025-09-28",
    "temp_0900": 26.6,
    "humidity_0900": 62.0,
    "temp_1530": 27.5,
    "humidity_1530": 53.0,
    "min_temp": 24.6,
    "min_humidity": 49.0,
    "max_temp": 27.3,
    "max_humidity": 73.0
  },
  {
    "reading_date": "2025-09-29",
    "temp_0900": 28.5,
    "humidity_0900": 75.0,
    "temp_1530": 26.5,
    "humidity_1530": 80.0,
    "min_temp": 23.9,
    "min_humidity": 58.0,
    "max_temp": 28.4,
    "max_humidity": 78.0
  },
  {
    "reading_date": "2025-09-30",
    "temp_0900": 27.3,
    "humidity_0900": 79.0,
    "temp_1530": 26.4,
    "humidity_1530": 49.0,
    "min_temp": 23.5,
    "min_humidity": 68.0,
    "max_temp": 28.4,
    "max_humidity": 78.0
  }
] as const

export function seedEnvMonitoringData(db: Db): void {
  const tableExists = db
    .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'env_monitoring_sheets'")
    .get()
  if (!tableExists) return

  const seeded = db
    .prepare("SELECT value FROM application_settings WHERE key = 'seed.envMonitoring2025'")
    .get() as { value: string } | undefined
  if (seeded?.value === '1') return

  const existingCount = (
    db.prepare('SELECT COUNT(*) AS n FROM env_monitoring_sheets').get() as { n: number }
  ).n

  if (existingCount === 0) {
    const byMonth = new Map<string, EnvReadingSeedRow[]>()
    for (const r of HEL_F_20A_SEED_READINGS) {
      const ym = r.reading_date.slice(0, 7)
      const list = byMonth.get(ym) ?? []
      list.push(r)
      byMonth.set(ym, list)
    }

    const insSheet = db.prepare(`
      INSERT INTO env_monitoring_sheets (
        year_month, location_name, equipment_code, doc_no, issue_no, rev_no,
        effective_date, revision_date, temp_min_c, temp_max_c, humidity_min_pct, humidity_max_pct,
        acceptance_remarks, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN')
    `)

    const insReading = db.prepare(`
      INSERT INTO env_monitoring_readings (
        sheet_id, reading_date, temp_0900, humidity_0900, temp_1530, humidity_1530,
        min_temp, min_humidity, max_temp, max_humidity
      ) VALUES (
        @sheet_id, @reading_date, @temp_0900, @humidity_0900, @temp_1530, @humidity_1530,
        @min_temp, @min_humidity, @max_temp, @max_humidity
      )
    `)

    for (const [ym, rows] of Array.from(byMonth.entries()).sort((a, b) => a[0].localeCompare(b[0]))) {
      const preMay = ym < '2025-05'
      const res = insSheet.run(
        ym,
        'MAIN LABORATORY',
        'HEL/LAB/HUM/001',
        'HEL/F/20a',
        preMay ? '2' : '3',
        preMay ? '1' : '2',
        preMay ? '2023-05-01' : '2025-05-01',
        preMay ? '2025-04-30' : '2027-04-30',
        18,
        30,
        40,
        85,
        ''
      )
      const sheetId = Number(res.lastInsertRowid)
      for (const row of rows) {
        insReading.run({ sheet_id: sheetId, ...row } as unknown as Record<string, string | number | null>)
      }
    }
  }

  db.prepare(
    "INSERT OR REPLACE INTO application_settings (key, value) VALUES ('seed.envMonitoring2025', '1')"
  ).run()
}
