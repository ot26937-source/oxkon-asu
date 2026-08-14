import { MigrationInterface, QueryRunner } from "typeorm";

export class MediaAssets1786724618615 implements MigrationInterface {
    name = 'MediaAssets1786724618615'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "media_assets" ("id" uuid NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "buildingId" uuid NOT NULL, "kind" character varying(32) NOT NULL DEFAULT 'unknown', "semanticType" character varying(64), "originalName" character varying(255) NOT NULL, "folderPath" character varying(1024), "sha256" character varying(64) NOT NULL, "mime" character varying(160) NOT NULL, "bytes" bigint NOT NULL, "s3KeyRaw" character varying(512) NOT NULL, "s3KeyPreview" character varying(512), "s3KeyWork" character varying(512), "width" integer, "height" integer, "exif" jsonb, "parentAssetId" uuid, "timecodeMs" integer, "status" character varying(16) NOT NULL DEFAULT 'registered', "error" text, CONSTRAINT "PK_ca47e9f67a5e5d8af1e75d66ee6" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_a109dcd8aa57939c694f49dda1" ON "media_assets" ("buildingId", "sha256") `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."IDX_a109dcd8aa57939c694f49dda1"`);
        await queryRunner.query(`DROP TABLE "media_assets"`);
    }

}
