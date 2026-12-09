import { DataTypes } from "sequelize";
import sequelize from "../config/dbconfig";

/**
 * "Only one process does this job" locks shared by all API workers (and servers).
 * A holder renews `expires_at`; when it dies the lease runs out and another worker takes over.
 */
const WorkerLease = sequelize.define("WorkerLease", {
    name: { type: DataTypes.STRING(80), primaryKey: true },
    holder: { type: DataTypes.STRING(120), allowNull: true },
    expires_at: { type: DataTypes.DATE, allowNull: true },
}, {
    tableName: "worker_leases",
    timestamps: true,
});

export default WorkerLease;
