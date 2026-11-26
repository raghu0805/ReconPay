package com.reconpay;

import com.reconpay.config.DatabaseUrlNormalizer;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.event.ApplicationEnvironmentPreparedEvent;
import org.springframework.context.ApplicationListener;

@SpringBootApplication
public class ReconPayApplication {

	public static void main(String[] args) {
		loadDotEnvIfPresent();
		SpringApplication app = new SpringApplication(ReconPayApplication.class);
		app.addListeners((ApplicationListener<ApplicationEnvironmentPreparedEvent>) event ->
			DatabaseUrlNormalizer.apply(event.getEnvironment())
		);
		app.run(args);
	}

	private static void loadDotEnvIfPresent() {
		for (Path candidate : List.of(Path.of(".env"), Path.of("backend", ".env"), Path.of("..", ".env"))) {
			if (!Files.isRegularFile(candidate)) {
				continue;
			}
			try {
				for (String rawLine : Files.readAllLines(candidate, StandardCharsets.UTF_8)) {
					String line = rawLine.trim();
					if (line.isEmpty() || line.startsWith("#")) {
						continue;
					}
					if (line.startsWith("export ")) {
						line = line.substring(7).trim();
					}
					int eq = line.indexOf('=');
					if (eq <= 0) {
						continue;
					}
					String key = line.substring(0, eq).trim();
					String value = stripQuotes(line.substring(eq + 1).trim());
					if (!key.isEmpty() && System.getenv(key) == null && System.getProperty(key) == null) {
						System.setProperty(key, value);
					}
				}
			} catch (IOException ignored) {
				// Ignore unreadable local .env file and continue with process environment
			}
		}
	}

	private static String stripQuotes(String value) {
		if (value.length() >= 2 &&
			((value.startsWith("\"") && value.endsWith("\"")) ||
				(value.startsWith("'") && value.endsWith("'")))) {
			return value.substring(1, value.length() - 1);
		}
		return value;
	}
}
