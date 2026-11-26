package com.reconpay;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;

import com.reconpay.config.DatabaseUrlNormalizer;
import com.reconpay.config.DatabaseUrlNormalizer.NormalizedDbProperties;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

class DatabaseUrlNormalizerTest {

    @Test
    void normalizesNeonLibpqUriIntoJdbcAndExtractsCredentials() {
        String neonUri = "postgresql://demo_user:s3cr3t%2Bpass@ep-demo-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require";

        NormalizedDbProperties props = DatabaseUrlNormalizer.normalize(neonUri, null, null);
        assertNotNull(props);
        assertEquals(
            "jdbc:postgresql://ep-demo-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require&channelBinding=require",
            props.jdbcUrl()
        );
        assertEquals("demo_user", props.username());
        assertEquals("s3cr3t+pass", props.password());
        assertEquals("org.postgresql.Driver", props.driverClassName());
    }

    @Test
    void rewritesChannelBindingInExistingJdbcUrlAndPreservesH2Bypass() {
        NormalizedDbProperties jdbcProps = DatabaseUrlNormalizer.normalize(
            "jdbc:postgresql://db.example.com:5432/neondb?sslmode=require&channel_binding=require",
            "app_user",
            "app_pass"
        );
        assertNotNull(jdbcProps);
        assertEquals(
            "jdbc:postgresql://db.example.com:5432/neondb?sslmode=require&channelBinding=require",
            jdbcProps.jdbcUrl()
        );
        assertEquals("app_user", jdbcProps.username());
        assertEquals("app_pass", jdbcProps.password());

        assertNull(DatabaseUrlNormalizer.normalize("jdbc:h2:mem:testdb", "sa", ""));
    }

    @Test
    void applyPopulatesSpringDatasourcePropertiesFromEnvironment() {
        MockEnvironment env = new MockEnvironment()
            .withProperty(
                "DB_URL",
                "postgresql://demo_user:secret@ep-demo.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
            );

        DatabaseUrlNormalizer.apply(env);

        assertEquals(
            "jdbc:postgresql://ep-demo.us-east-2.aws.neon.tech/neondb?sslmode=require&channelBinding=require",
            env.getProperty("spring.datasource.url")
        );
        assertEquals("demo_user", env.getProperty("spring.datasource.username"));
        assertEquals("secret", env.getProperty("spring.datasource.password"));
        assertEquals("org.postgresql.Driver", env.getProperty("spring.datasource.driver-class-name"));
    }
}
