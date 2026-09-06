package at.jtphysio;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.cache.annotation.EnableCaching;

@SpringBootApplication
@EnableCaching
public class JTHealthApplication {

    public static void main(String[] args) {
        SpringApplication.run(JTHealthApplication.class, args);
    }
}
